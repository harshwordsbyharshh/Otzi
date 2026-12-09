import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  isValidIndustry,
  isValidTimeline,
  normalizePhoneNumber,
  sanitizeConversationalServices,
  sanitizeDisciplines,
  sanitizeSourcePath,
} from "../lib/security/validation.ts";
import { processLeadSubmission } from "../lib/leads/submitLead.ts";
import { broadcastLeadsChanged } from "../lib/leads/realtimeBroadcast.ts";
import {
  deleteAdminLead,
  getAdminLeadsSummary,
  updateAdminLeadStatus,
} from "../lib/leads/adminLeads.ts";
import { BoundedRateLimiter } from "../lib/security/rateLimit.ts";
import { PRIVACY_NOTICE_VERSION } from "../types/lead.ts";

test("normalizePhoneNumber handles +91, trunk zero, formatting, global E.164, and rejects invalid", () => {
  assert.deepEqual(normalizePhoneNumber("98765 43210", "+91"), {
    valid: true,
    phone: "+919876543210",
  });
  assert.deepEqual(normalizePhoneNumber("09876543210", "+91"), {
    valid: true,
    phone: "+919876543210",
  });
  assert.deepEqual(normalizePhoneNumber("+1 (415) 555-0199"), {
    valid: true,
    phone: "+14155550199",
  });
  assert.deepEqual(normalizePhoneNumber("+971 50 123 4567"), {
    valid: true,
    phone: "+971501234567",
  });
  assert.equal(normalizePhoneNumber("1234567890", "+91").valid, false);
  assert.equal(normalizePhoneNumber("abc", "+91").valid, false);
  assert.equal(normalizePhoneNumber("", "+91").valid, false);
});

test("sanitizeConversationalServices enforces allowlist, Not sure yet exclusivity, and deterministic sort", () => {
  const multi = sanitizeConversationalServices([
    "Search Engine Optimization",
    "AI Agents & Automation",
    "Search Engine Optimization",
  ]);
  assert.equal(multi.valid, true);
  assert.deepEqual(multi.services, [
    "AI Agents & Automation",
    "Search Engine Optimization",
  ]);

  const notSure = sanitizeConversationalServices(["Not sure yet"]);
  assert.equal(notSure.valid, true);
  assert.deepEqual(notSure.services, ["Not sure yet"]);

  assert.equal(
    sanitizeConversationalServices(["Not sure yet", "Paid Advertising"]).valid,
    false
  );
  assert.equal(sanitizeConversationalServices([]).valid, false);
  assert.equal(sanitizeConversationalServices(["Creative Production"]).valid, false);
  assert.equal(sanitizeDisciplines(["Creative Production"]).valid, true);
});

test("industry, timeline, and source_path validators enforce allowlists and strip query params", () => {
  assert.equal(isValidIndustry("Healthcare / Clinic / Hospital"), true);
  assert.equal(isValidIndustry("Crypto"), false);
  assert.equal(isValidTimeline("Within 30 days"), true);
  assert.equal(isValidTimeline("Next year"), false);

  assert.deepEqual(sanitizeSourcePath("/services?utm_source=ads#top"), {
    valid: true,
    sourcePath: "/services",
  });
  assert.equal(sanitizeSourcePath("//evil.com").valid, false);
  assert.equal(sanitizeSourcePath("services").valid, false);
});

test("processLeadSubmission conversational flow normalizes empty fields, persists, and broadcasts once", async () => {
  const insertedRows = [];
  const broadcasts = [];
  const subId = randomUUID();

  const res = await processLeadSubmission(
    {
      full_name: "Priya Sharma",
      organization: "   ",
      email: "",
      phone: "098765 43210",
      country_code: "+91",
      disciplines: ["Search Engine Optimization", "Paid Advertising"],
      industry: "Jewellery",
      timeline: "As soon as possible",
      details: "  ",
      source_path: "/work/demo?ref=ad",
      submission_id: subId,
      privacy_acknowledged: true,
    },
    {
      getHeaders: async () => new Headers({ "x-vercel-forwarded-for": "203.0.113.10" }),
      rateLimiter: new BoundedRateLimiter({ windowMs: 60_000, maxRequests: 5 }),
      broadcastLeads: async (opts) => {
        broadcasts.push(opts);
        return { sent: true, status: 202 };
      },
      getClient: () => ({
        from: () => ({
          insert: async (row) => {
            insertedRows.push(row);
            return { error: null };
          },
        }),
      }),
    }
  );

  assert.deepEqual(res, { success: true });
  assert.equal(insertedRows.length, 1);
  assert.equal(insertedRows[0].email, null);
  assert.equal(insertedRows[0].organization, null);
  assert.equal(insertedRows[0].details, null);
  assert.equal(insertedRows[0].phone, "+919876543210");
  assert.equal(insertedRows[0].source_path, "/work/demo");
  assert.equal(insertedRows[0].privacy_notice_version, PRIVACY_NOTICE_VERSION);
  assert.ok(insertedRows[0].privacy_acknowledged_at);
  assert.deepEqual(insertedRows[0].disciplines, [
    "Paid Advertising",
    "Search Engine Optimization",
  ]);
  assert.deepEqual(broadcasts, [{ action: "inserted" }]);
});

test("processLeadSubmission idempotency handles identical retry vs conflicting reuse", async () => {
  const subId = randomUUID();
  const stored = {
    full_name: "Rohan Verma",
    organization: null,
    email: null,
    phone: "+919876543211",
    disciplines: ["AI Agents & Automation", "Custom Web Development"],
    industry: "Real Estate",
    timeline: "Within 1–3 months",
    details: null,
    source_path: "/contact",
    privacy_notice_version: PRIVACY_NOTICE_VERSION,
  };
  const broadcasts = [];

  const makeMockClient = (errCode = "23505", msg = "duplicate key violates unique constraint idx_leads_submission_id_unique") => ({
    from: () => ({
      insert: async () => ({ error: { code: errCode, message: msg } }),
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: stored, error: null }),
        }),
      }),
    }),
  });

  // Identical retry with reordered services succeeds without duplicate broadcast
  const retryRes = await processLeadSubmission(
    {
      full_name: "Rohan Verma",
      phone: "9876543211",
      country_code: "+91",
      disciplines: ["Custom Web Development", "AI Agents & Automation"],
      industry: "Real Estate",
      timeline: "Within 1–3 months",
      source_path: "/contact",
      submission_id: subId,
      privacy_acknowledged: true,
    },
    {
      getHeaders: async () => new Headers({ "x-vercel-forwarded-for": "203.0.113.11" }),
      rateLimiter: new BoundedRateLimiter({ windowMs: 60_000, maxRequests: 5 }),
      broadcastLeads: async (opts) => {
        broadcasts.push(opts);
        return { sent: true };
      },
      getClient: () => makeMockClient(),
    }
  );
  assert.deepEqual(retryRes, { success: true });
  assert.equal(broadcasts.length, 0);

  // Conflicting payload with same submission_id is rejected without leaking existing PII
  const conflictRes = await processLeadSubmission(
    {
      full_name: "Different Person",
      phone: "9876543211",
      country_code: "+91",
      disciplines: ["Custom Web Development"],
      industry: "Real Estate",
      timeline: "Within 1–3 months",
      source_path: "/contact",
      submission_id: subId,
      privacy_acknowledged: true,
    },
    {
      getHeaders: async () => new Headers({ "x-vercel-forwarded-for": "203.0.113.12" }),
      rateLimiter: new BoundedRateLimiter({ windowMs: 60_000, maxRequests: 5 }),
      broadcastLeads: async (opts) => {
        broadcasts.push(opts);
        return { sent: true };
      },
      getClient: () => makeMockClient(),
    }
  );
  assert.equal(conflictRes.success, false);
  assert.equal(conflictRes.lead, undefined);
  assert.ok(!conflictRes.error?.includes("Rohan"));
  assert.equal(broadcasts.length, 0);
});

test("processLeadSubmission succeeds even when broadcast fails, and honeypot never broadcasts", async () => {
  const broadcasts = [];
  const hpRes = await processLeadSubmission(
    {
      full_name: "Bot",
      phone: "9876543212",
      disciplines: ["Not sure yet"],
      industry: "Other",
      timeline: "Just exploring",
      source_path: "/",
      submission_id: randomUUID(),
      privacy_acknowledged: true,
      website: "https://spam.example",
    },
    {
      broadcastLeads: async (opts) => {
        broadcasts.push(opts);
        return { sent: true };
      },
    }
  );
  assert.deepEqual(hpRes, { success: true });
  assert.equal(broadcasts.length, 0);

  const okRes = await processLeadSubmission(
    {
      full_name: "Valid User",
      phone: "9876543213",
      disciplines: ["Not sure yet"],
      industry: "Other",
      timeline: "Just exploring",
      source_path: "/",
      submission_id: randomUUID(),
      privacy_acknowledged: true,
    },
    {
      getHeaders: async () => new Headers({ "x-vercel-forwarded-for": "203.0.113.13" }),
      rateLimiter: new BoundedRateLimiter({ windowMs: 60_000, maxRequests: 5 }),
      broadcastLeads: async () => ({ sent: false, status: 503 }),
      getClient: () => ({
        from: () => ({ insert: async () => ({ error: null }) }),
      }),
    }
  );
  assert.deepEqual(okRes, { success: true });
});

test("broadcastLeadsChanged sends zero-PII private payload and handles network errors safely", async () => {
  let capturedBody = null;
  const ok = await broadcastLeadsChanged({
    action: "inserted",
    supabaseUrl: "https://example.supabase.co",
    serviceRoleKey: "service-key",
    fetchFn: async (_url, init) => {
      capturedBody = JSON.parse(String(init?.body));
      return new Response(null, { status: 202 });
    },
  });
  assert.equal(ok.sent, true);
  assert.equal(capturedBody.messages[0].topic, "admin-leads");
  assert.equal(capturedBody.messages[0].private, true);
  assert.equal(capturedBody.messages[0].payload.action, "inserted");
  assert.equal(capturedBody.messages[0].payload.phone, undefined);
  assert.equal(capturedBody.messages[0].payload.email, undefined);

  const fail = await broadcastLeadsChanged({
    action: "updated",
    supabaseUrl: "https://example.supabase.co",
    serviceRoleKey: "service-key",
    fetchFn: async () => {
      throw new Error("network down");
    },
  });
  assert.equal(fail.sent, false);
});

test("adminLeads enforces authorization, computes newCount, and broadcasts updates/deletes", async () => {
  const broadcasts = [];
  const sampleLeads = [
    { id: randomUUID(), status: "new" },
    { id: randomUUID(), status: "contacted" },
    { id: randomUUID(), status: "new" },
  ];

  const summary = await getAdminLeadsSummary({
    verifyAuth: async () => ({
      role: "editor",
      supabase: {
        from: () => ({
          select: () => ({
            order: async () => ({ data: sampleLeads, error: null }),
          }),
        }),
      },
    }),
  });
  assert.equal(summary.leads.length, 3);
  assert.equal(summary.newCount, 2);

  const upd = await updateAdminLeadStatus(sampleLeads[0].id, "contacted", {
    broadcastLeads: async (o) => {
      broadcasts.push(o);
      return { sent: true };
    },
    verifyAuth: async () => ({
      role: "editor",
      supabase: {
        from: () => ({
          update: () => ({ eq: async () => ({ error: null }) }),
        }),
      },
    }),
  });
  assert.deepEqual(upd, { success: true });
  assert.deepEqual(broadcasts[0], { action: "updated" });

  const delDenied = await deleteAdminLead(sampleLeads[0].id, {
    verifyAuth: async ({ requiredRole } = {}) => {
      if (requiredRole === "admin") {
        throw new Error("UNAUTHORIZED: Administrator permissions required.");
      }
      return {};
    },
  });
  assert.equal(delDenied.success, false);
  assert.match(delDenied.error || "", /UNAUTHORIZED/);
});

test("processLeadSubmission rejects missing privacy acknowledgement without DB insert or broadcast", async () => {
  let insertCalled = false;
  let broadcastCalled = false;

  for (const privacyValue of [false, undefined]) {
    const res = await processLeadSubmission(
      {
        full_name: "Privacy Test",
        phone: "9876543214",
        disciplines: ["Paid Advertising"],
        industry: "Real Estate",
        timeline: "Within 30 days",
        source_path: "/contact",
        submission_id: randomUUID(),
        ...(privacyValue === undefined ? {} : { privacy_acknowledged: privacyValue }),
      },
      {
        getHeaders: async () => new Headers({ "x-vercel-forwarded-for": "203.0.113.20" }),
        rateLimiter: new BoundedRateLimiter({ windowMs: 60_000, maxRequests: 5 }),
        broadcastLeads: async () => {
          broadcastCalled = true;
          return { sent: true };
        },
        getClient: () => ({
          from: () => ({
            insert: async () => {
              insertCalled = true;
              return { error: null };
            },
          }),
        }),
      }
    );
    assert.equal(res.success, false);
    assert.match(res.error || "", /privacy|acknowledge/i);
  }
  assert.equal(insertCalled, false);
  assert.equal(broadcastCalled, false);
});

test("processLeadSubmission enforces independent IP, phone, and email rate limits", async () => {
  // 1) Same phone across 6 distinct IPs -> blocked on 6th
  const phoneLimiter = new BoundedRateLimiter({ windowMs: 60_000, maxRequests: 5 });
  for (let i = 1; i <= 6; i++) {
    const res = await processLeadSubmission(
      {
        full_name: "Phone Limiter",
        phone: "9876543299",
        disciplines: ["Not sure yet"],
        industry: "Other",
        timeline: "Just exploring",
        source_path: "/contact",
        submission_id: randomUUID(),
        privacy_acknowledged: true,
      },
      {
        getHeaders: async () => new Headers({ "x-vercel-forwarded-for": `203.0.113.${30 + i}` }),
        rateLimiter: phoneLimiter,
        broadcastLeads: async () => ({ sent: true }),
        getClient: () => ({ from: () => ({ insert: async () => ({ error: null }) }) }),
      }
    );
    if (i <= 5) {
      assert.equal(res.success, true, `phone attempt ${i} should succeed`);
    } else {
      assert.equal(res.success, false, "6th attempt on same phone from different IP should fail");
      assert.match(res.error || "", /too many/i);
    }
  }

  // 2) Same IP across 6 distinct phones -> blocked on 6th
  const ipLimiter = new BoundedRateLimiter({ windowMs: 60_000, maxRequests: 5 });
  for (let i = 1; i <= 6; i++) {
    const res = await processLeadSubmission(
      {
        full_name: "IP Limiter",
        phone: `987654330${i}`,
        disciplines: ["Not sure yet"],
        industry: "Other",
        timeline: "Just exploring",
        source_path: "/contact",
        submission_id: randomUUID(),
        privacy_acknowledged: true,
      },
      {
        getHeaders: async () => new Headers({ "x-vercel-forwarded-for": "203.0.113.50" }),
        rateLimiter: ipLimiter,
        broadcastLeads: async () => ({ sent: true }),
        getClient: () => ({ from: () => ({ insert: async () => ({ error: null }) }) }),
      }
    );
    if (i <= 5) {
      assert.equal(res.success, true, `IP attempt ${i} should succeed`);
    } else {
      assert.equal(res.success, false, "6th attempt from same IP with different phones should fail");
      assert.match(res.error || "", /too many/i);
    }
  }

  // 3) Same email across 6 distinct IPs & distinct phones -> blocked on 6th
  const emailLimiter = new BoundedRateLimiter({ windowMs: 60_000, maxRequests: 5 });
  for (let i = 1; i <= 6; i++) {
    const res = await processLeadSubmission(
      {
        full_name: "Email Limiter",
        phone: `987654340${i}`,
        email: "shared-rate@example.com",
        disciplines: ["Not sure yet"],
        industry: "Other",
        timeline: "Just exploring",
        source_path: "/contact",
        submission_id: randomUUID(),
        privacy_acknowledged: true,
      },
      {
        getHeaders: async () => new Headers({ "x-vercel-forwarded-for": `203.0.113.${60 + i}` }),
        rateLimiter: emailLimiter,
        broadcastLeads: async () => ({ sent: true }),
        getClient: () => ({ from: () => ({ insert: async () => ({ error: null }) }) }),
      }
    );
    if (i <= 5) {
      assert.equal(res.success, true, `email attempt ${i} should succeed`);
    } else {
      assert.equal(res.success, false, "6th attempt on same email from different IP/phone should fail");
      assert.match(res.error || "", /too many/i);
    }
  }
});

test("processLeadSubmission handles lost-response committed retry without duplicate row or broadcast", async () => {
  const sharedId = randomUUID();
  const storedRows = [];
  const broadcasts = [];

  const mockClient = () => ({
    from: () => ({
      insert: async (row) => {
        if (storedRows.some((r) => r.submission_id === row.submission_id)) {
          return { error: { code: "23505", message: "duplicate key value violates unique constraint \"idx_leads_submission_id_unique\"" } };
        }
        storedRows.push({ ...row });
        return { error: null };
      },
      select: () => ({
        eq: (_col, val) => ({
          maybeSingle: async () => ({
            data: storedRows.find((r) => r.submission_id === val) ?? null,
            error: null,
          }),
        }),
      }),
    }),
  });

  const payload = {
    full_name: "Retry Customer",
    phone: "+91 98765 43219",
    organization: "Retry Studio",
    email: "retry@example.com",
    disciplines: ["Search Engine Optimization", "Paid Advertising"],
    industry: "Jewellery",
    timeline: "Within 1–3 months",
    details: "Lost network response simulation",
    source_path: "/services",
    submission_id: sharedId,
    privacy_acknowledged: true,
  };

  // First call commits to DB, simulate caller losing response
  const firstRes = await processLeadSubmission(payload, {
    getHeaders: async () => new Headers({ "x-vercel-forwarded-for": "203.0.113.80" }),
    rateLimiter: new BoundedRateLimiter({ windowMs: 60_000, maxRequests: 5 }),
    broadcastLeads: async (opts) => {
      broadcasts.push(opts);
      return { sent: true };
    },
    getClient: mockClient,
  });
  assert.deepEqual(firstRes, { success: true });
  assert.equal(storedRows.length, 1);
  assert.equal(broadcasts.length, 1);

  // Retry with reversed discipline order & same submission_id
  const retryRes = await processLeadSubmission(
    {
      ...payload,
      disciplines: ["Paid Advertising", "Search Engine Optimization"],
    },
    {
      getHeaders: async () => new Headers({ "x-vercel-forwarded-for": "203.0.113.80" }),
      rateLimiter: new BoundedRateLimiter({ windowMs: 60_000, maxRequests: 5 }),
      broadcastLeads: async (opts) => {
        broadcasts.push(opts);
        return { sent: true };
      },
      getClient: mockClient,
    }
  );
  assert.deepEqual(retryRes, { success: true });
  assert.equal(storedRows.length, 1, "must not create duplicate DB row");
  assert.equal(broadcasts.length, 1, "must not emit duplicate broadcast on retry");
});
