import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { parseEnvContent, validateStagingEnvironment } from "../lib/env/stagingGuard.ts";

const rawMode = process.argv[2];
const mode = rawMode === "start" ? "start" : rawMode === "build" ? "build" : "dev";
const port = process.argv[3] || "3001";
const rootDir = process.cwd();
const stagingPath = path.join(rootDir, ".env.staging.local");
const prodPath = path.join(rootDir, ".env.local");

if (!fs.existsSync(stagingPath)) {
  console.error(
    "[staging] Missing .env.staging.local. Create it before running staging."
  );
  process.exit(1);
}

const stagingEnv = parseEnvContent(fs.readFileSync(stagingPath, "utf-8"));
const prodEnv = fs.existsSync(prodPath)
  ? parseEnvContent(fs.readFileSync(prodPath, "utf-8"))
  : {};

const check = validateStagingEnvironment(stagingEnv, prodEnv);
if (!check.valid) {
  console.error("[staging] Refusing to start due to environment safety checks:");
  for (const err of check.errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(`[staging] Mode: ${mode} | Port: ${port}`);
console.log(`[staging] Supabase host: ${check.stagingHost}`);
console.log(
  `[staging] Cloudinary enabled: ${check.cloudinaryEnabled ? "isolated" : "false (disabled)"}`
);

const nextBin = path.join(rootDir, "node_modules", "next", "dist", "bin", "next");
const nextArgs = mode === "build" ? [nextBin, "build"] : [nextBin, mode, "-p", port];
const child = spawn(process.execPath, nextArgs, {
  cwd: rootDir,
  stdio: "inherit",
  env: {
    ...process.env,
    ...check.sanitizedEnv,
  },
});

child.on("exit", (code) => {
  process.exit(code ?? 0);
});
