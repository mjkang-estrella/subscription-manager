import { spawnSync } from "node:child_process";
import { redactSecret } from "../shared/convexUrls.js";

const deployKey = process.env.CONVEX_DEPLOY_KEY?.trim() ?? "";

function run(command: string, args: string[], env = process.env) {
  const result = spawnSync(command, args, { stdio: "inherit", env });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!deployKey) {
  run("npx", ["--no-install", "tsx", "scripts/write-convex-runtime.ts"]);
  run("npm", ["run", "build"]);
  process.exit(0);
}

const secret = process.env.CONVEX_BRIDGE_SECRET ?? "";
if (secret.length < 16) {
  console.error(
    "Production Convex deploy needs CONVEX_BRIDGE_SECRET (at least 16 characters) in the Vercel environment.",
  );
  process.exit(1);
}

const setResult = spawnSync(
  "npx",
  ["--no-install", "convex", "env", "set", "CONVEX_BRIDGE_SECRET"],
  {
    input: secret,
    encoding: "utf8",
    env: process.env,
  },
);
const redact = (text: string | null) => redactSecret(text ?? "", secret);
if (setResult.stdout) process.stdout.write(redact(setResult.stdout));
if (setResult.stderr) process.stderr.write(redact(setResult.stderr));
if ((setResult.status ?? 1) !== 0) {
  console.error("Could not store the bridge secret on the Convex deployment.");
  process.exit(setResult.status ?? 1);
}

const deployEnv = { ...process.env };
delete deployEnv.CONVEX_BRIDGE_SECRET;
deployEnv.FOLIO_EXPLICIT_CONVEX_URL = process.env.CONVEX_URL?.trim() ?? "";
deployEnv.FOLIO_EXPLICIT_CONVEX_SITE_URL =
  process.env.CONVEX_SITE_URL?.trim() ?? "";
// The deploy injects its own URL. Don't let an empty explicit value block that.
if (!deployEnv.FOLIO_EXPLICIT_CONVEX_URL) delete deployEnv.CONVEX_URL;
if (!deployEnv.FOLIO_EXPLICIT_CONVEX_SITE_URL)
  delete deployEnv.CONVEX_SITE_URL;

run(
  "npx",
  [
    "--no-install",
    "convex",
    "deploy",
    "--yes",
    "--typecheck",
    "disable",
    "--cmd-url-env-var-name",
    "CONVEX_URL",
    "--cmd",
    "npx --no-install tsx scripts/write-convex-runtime.ts && npm run build",
  ],
  deployEnv,
);
