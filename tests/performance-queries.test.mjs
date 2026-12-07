import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  fetchPublishedProjectNavList,
  fetchPublishedProjectSitemapEntries,
  getPublishedProjects,
  getPublishedProjectBySlug,
  getPublishedProjectNavList,
  getPublishedProjectSitemapEntries,
} from "../lib/supabase/projects.ts";

function makeMockPublicClient(rows) {
  const accessedTables = [];
  const selectedColumns = [];
  const filters = [];
  let storageCalls = 0;

  const client = {
    from: (table) => {
      accessedTables.push(table);
      return {
        select: (cols) => {
          selectedColumns.push(cols);
          return {
            eq: (col, val) => {
              filters.push([col, val]);
              return {
                order: async () => ({ data: rows, error: null }),
              };
            },
          };
        },
      };
    },
    storage: {
      from: () => {
        storageCalls += 1;
        return {};
      },
    },
  };

  return {
    client,
    accessedTables,
    selectedColumns,
    filters,
    getStorageCalls: () => storageCalls,
  };
}

test("fetchPublishedProjectNavList: orders featured reels first, deduplicates, and avoids media/storage queries", async () => {
  const mock = makeMockPublicClient([
    {
      id: "p-post",
      slug: "static-post",
      title: "Static Post",
      asset_type: "POST",
      is_featured: false,
      featured_order: null,
      created_at: "2026-10-05T00:00:00.000Z",
    },
    {
      id: "p-feat-2",
      slug: "feat-2",
      title: "Featured Two",
      asset_type: "REEL",
      is_featured: true,
      featured_order: 2,
      created_at: "2026-10-01T00:00:00.000Z",
    },
    {
      id: "p-feat-1",
      slug: "feat-1",
      title: "Featured One",
      asset_type: "REEL",
      is_featured: true,
      featured_order: 1,
      created_at: "2026-10-02T00:00:00.000Z",
    },
    {
      id: "p-feat-1",
      slug: "feat-1",
      title: "Featured One Duplicate",
      asset_type: "REEL",
      is_featured: true,
      featured_order: 1,
      created_at: "2026-10-02T00:00:00.000Z",
    },
  ]);

  let serviceRoleCalled = false;
  const nav = await fetchPublishedProjectNavList({
    createPublicClient: () => mock.client,
    createServiceRoleClient: () => {
      serviceRoleCalled = true;
      return null;
    },
  });

  assert.deepEqual(nav, [
    { slug: "feat-1", title: "Featured One" },
    { slug: "feat-2", title: "Featured Two" },
    { slug: "static-post", title: "Static Post" },
  ]);
  assert.deepEqual(mock.accessedTables, ["projects"]);
  assert.deepEqual(mock.filters, [["published", true]]);
  assert.equal(mock.selectedColumns[0], "id, slug, title, asset_type, is_featured, featured_order, created_at");
  assert.equal(mock.getStorageCalls(), 0);
  assert.equal(serviceRoleCalled, false);
});

test("fetchPublishedProjectSitemapEntries: uses real updated_at/created_at timestamps without media signing", async () => {
  const mock = makeMockPublicClient([
    {
      id: "p-1",
      slug: "reel-one",
      asset_type: "REEL",
      is_featured: true,
      featured_order: 1,
      created_at: "2026-09-01T00:00:00.000Z",
      updated_at: "2026-11-15T12:30:00.000Z",
    },
    {
      id: "p-2",
      slug: "post-two",
      asset_type: "POST",
      is_featured: false,
      featured_order: null,
      created_at: "2026-10-10T08:00:00.000Z",
      updated_at: null,
    },
  ]);

  const entries = await fetchPublishedProjectSitemapEntries({
    createPublicClient: () => mock.client,
  });

  assert.equal(entries.length, 2);
  assert.equal(entries[0].slug, "reel-one");
  assert.equal(entries[0].lastModified.toISOString(), "2026-11-15T12:30:00.000Z");
  assert.equal(entries[1].slug, "post-two");
  assert.equal(entries[1].lastModified.toISOString(), "2026-10-10T08:00:00.000Z");
  assert.deepEqual(mock.accessedTables, ["projects"]);
  assert.deepEqual(mock.filters, [["published", true]]);
  assert.equal(mock.getStorageCalls(), 0);
});

test("React.cache wrappers and lightweight route wiring eliminate duplicate queries and generateStaticParams", () => {
  assert.equal(typeof getPublishedProjects, "function");
  assert.equal(typeof getPublishedProjectBySlug, "function");
  assert.equal(typeof getPublishedProjectNavList, "function");
  assert.equal(typeof getPublishedProjectSitemapEntries, "function");

  const detailPage = fs.readFileSync(
    path.resolve("app/work/[slug]/page.tsx"),
    "utf-8"
  );
  assert.equal(
    detailPage.includes("generateStaticParams"),
    false,
    "force-dynamic detail route should not export contradictory generateStaticParams"
  );
  assert.ok(
    detailPage.includes("getPublishedProjectNavList()"),
    "WorkDetailPage must use lightweight getPublishedProjectNavList() for prev/next navigation"
  );

  const sitemapSrc = fs.readFileSync(path.resolve("app/sitemap.ts"), "utf-8");
  assert.ok(
    sitemapSrc.includes("getPublishedProjectSitemapEntries()"),
    "sitemap.ts must use lightweight getPublishedProjectSitemapEntries()"
  );
  assert.equal(
    /=\s*new\s+Date\s*\(\s*\)/.test(sitemapSrc),
    false,
    "sitemap.ts must not generate synthetic new Date() timestamps per request"
  );
});
