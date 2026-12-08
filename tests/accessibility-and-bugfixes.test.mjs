import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { computeScrubberSeekTime } from "../lib/media/scrubber.ts";

test("computeScrubberSeekTime: handles ArrowLeft, ArrowRight, Home, End, clamping, and invalid inputs", () => {
  assert.equal(
    computeScrubberSeekTime({ key: "ArrowRight", currentTime: 10, duration: 30 }),
    15
  );
  assert.equal(
    computeScrubberSeekTime({ key: "ArrowUp", currentTime: 28, duration: 30 }),
    30
  );
  assert.equal(
    computeScrubberSeekTime({ key: "ArrowLeft", currentTime: 12, duration: 30 }),
    7
  );
  assert.equal(
    computeScrubberSeekTime({ key: "ArrowDown", currentTime: 3, duration: 30 }),
    0
  );
  assert.equal(
    computeScrubberSeekTime({ key: "Home", currentTime: 18, duration: 30 }),
    0
  );
  assert.equal(
    computeScrubberSeekTime({ key: "End", currentTime: 4, duration: 30 }),
    30
  );
  assert.equal(
    computeScrubberSeekTime({ key: "Space", currentTime: 10, duration: 30 }),
    null
  );
  assert.equal(
    computeScrubberSeekTime({ key: "ArrowRight", currentTime: 0, duration: 0 }),
    null
  );
});

test("CTA Button call sites omit redundant arrow characters while Button preserves its arrow icon", () => {
  const buttonSrc = fs.readFileSync(path.resolve("components/ui/Button.tsx"), "utf-8");
  assert.ok(buttonSrc.includes("→"), "Button component must preserve its arrow indicator");

  const files = [
    "app/about/page.tsx",
    "app/services/page.tsx",
    "app/work/page.tsx",
    "app/work/[slug]/page.tsx",
    "components/contact/ContactForm.tsx",
    "app/admin/(protected)/projects/ProjectForm.tsx",
    "app/admin/(protected)/projects/ProjectListClient.tsx",
  ];

  for (const rel of files) {
    const src = fs.readFileSync(path.resolve(rel), "utf-8");
    assert.equal(
      /buttonLabel="[^"]*→|emptyCtaLabel="[^"]*→/.test(src),
      false,
      `${rel} must not pass redundant arrow characters in CTA label props`
    );
    const buttonTags = src.match(/<Button[\s\S]*?<\/Button>/g) || [];
    for (const tag of buttonTags) {
      assert.equal(
        tag.includes("→"),
        false,
        `${rel} contains redundant arrow inside <Button>: ${tag}`
      );
    }
  }
});

test("Project detail page avoids duplicate summary/context and empty summary containers", () => {
  const projectsSrc = fs.readFileSync(path.resolve("lib/supabase/projects.ts"), "utf-8");
  assert.equal(
    projectsSrc.includes("context: p.description || undefined"),
    false,
    "lib/supabase/projects.ts must not duplicate p.description into context"
  );

  const detailSrc = fs.readFileSync(path.resolve("app/work/[slug]/page.tsx"), "utf-8");
  assert.ok(detailSrc.includes("hasSummary"), "Detail page must guard summary rendering");
  assert.ok(
    detailSrc.includes("hasDistinctContext"),
    "Detail page must suppress duplicate context matching summary"
  );
});

test("Admin cleanup and semantic landmarks: sequential numbering, provider-neutral storage label, no nested main, skip link", () => {
  const projectForm = fs.readFileSync(
    path.resolve("app/admin/(protected)/projects/ProjectForm.tsx"),
    "utf-8"
  );
  assert.ok(projectForm.includes("01. PRODUCTION IDENTIFIER"));
  assert.ok(projectForm.includes("02. FORMAT &amp; TAXONOMY"));
  assert.ok(projectForm.includes("03. EDITORIAL NARRATIVE &amp; BRIEF"));
  assert.ok(projectForm.includes("04. PUBLISHING STATE &amp; CONTROLS"));
  assert.equal(projectForm.includes("05. PUBLISHING STATE"), false);

  const mediaManager = fs.readFileSync(
    path.resolve("components/media/ProjectMediaManager.tsx"),
    "utf-8"
  );
  assert.equal(
    mediaManager.includes("otzi-media"),
    false,
    "ProjectMediaManager should use provider-neutral storage wording instead of hardcoded otzi-media"
  );

  const resetPw = fs.readFileSync(
    path.resolve("app/admin/reset-password/page.tsx"),
    "utf-8"
  );
  assert.equal(
    /<main\b/.test(resetPw),
    false,
    "reset-password page must not render a nested <main> landmark"
  );

  const rootLayout = fs.readFileSync(path.resolve("app/layout.tsx"), "utf-8");
  assert.ok(rootLayout.includes('href="#main-content"'));
  assert.ok(rootLayout.includes('id="main-content"'));
});

