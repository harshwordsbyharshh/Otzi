import test from "node:test";
import assert from "node:assert/strict";

import {
  parseEnvContent,
  validateStagingEnvironment,
} from "../lib/env/stagingGuard.ts";

test("validateStagingEnvironment: blocks placeholder values, production Supabase host, and production Cloudinary", () => {
  const prodEnv = {
    NEXT_PUBLIC_SUPABASE_URL: "https://hlcwthrcglwzoeqjdctc.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "prod-pub-key",
    SUPABASE_SERVICE_ROLE_KEY: "prod-service-role",
    NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: "jdn58nxv",
    CLOUDINARY_API_KEY: "prod-cloud-key",
    CLOUDINARY_API_SECRET: "prod-cloud-secret",
  };

  // 1. Placeholders rejected
  const placeholderRes = validateStagingEnvironment(
    {
      NEXT_PUBLIC_SUPABASE_URL: "https://YOUR-STAGING-PROJECT-REF.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "YOUR-STAGING-PUBLISHABLE-KEY",
    },
    prodEnv
  );
  assert.equal(placeholderRes.valid, false);
  assert.equal(placeholderRes.errors.length >= 2, true);

  // 2. Production Supabase host blocked
  const prodMatchRes = validateStagingEnvironment(
    {
      NEXT_PUBLIC_SUPABASE_URL: "https://hlcwthrcglwzoeqjdctc.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "some-key",
    },
    prodEnv
  );
  assert.equal(prodMatchRes.valid, false);
  assert.ok(prodMatchRes.errors.some((e) => e.includes("SAFETY BLOCK")));

  // 3. Production Cloudinary cloud name or secret blocked
  const prodCloudRes = validateStagingEnvironment(
    {
      NEXT_PUBLIC_SUPABASE_URL: "https://otzi-staging-123.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "staging-pub-key",
      NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: "jdn58nxv",
    },
    prodEnv
  );
  assert.equal(prodCloudRes.valid, false);
  assert.ok(prodCloudRes.errors.some((e) => e.includes("CLOUDINARY")));
});

test("validateStagingEnvironment: valid staging config blanks out .env.local keys and disables Cloudinary when unconfigured", () => {
  const prodEnv = parseEnvContent(`
NEXT_PUBLIC_SUPABASE_URL=https://hlcwthrcglwzoeqjdctc.supabase.co
SUPABASE_SERVICE_ROLE_KEY=prod-secret
NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME=jdn58nxv
CLOUDINARY_API_KEY=prod-key
CLOUDINARY_API_SECRET=prod-secret
`);

  const stagingEnv = parseEnvContent(`
NEXT_PUBLIC_SUPABASE_URL=https://otzi-staging-ref.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=staging-anon-key
NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
`);

  const res = validateStagingEnvironment(stagingEnv, prodEnv);
  assert.equal(res.valid, true);
  assert.equal(res.stagingHost, "otzi-staging-ref.supabase.co");
  assert.equal(res.cloudinaryEnabled, false);
  assert.equal(res.sanitizedEnv.OTZI_ENV, "staging");
  assert.equal(res.sanitizedEnv.SUPABASE_SERVICE_ROLE_KEY, "");
  assert.equal(res.sanitizedEnv.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME, "");
  assert.equal(res.sanitizedEnv.CLOUDINARY_API_SECRET, "");
});
