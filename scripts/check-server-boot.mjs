import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, ".server-boot");

function tsFiles(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...tsFiles(path));
    else if (entry.name.endsWith(".ts")) found.push(path);
  }
  return found;
}

function compiledFiles(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...compiledFiles(path));
    else if (entry.name.endsWith(".js")) found.push(path);
  }
  return found;
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

await build({
  entryPoints: [
    ...tsFiles(join(root, "api")),
    ...tsFiles(join(root, "server")),
    ...tsFiles(join(root, "shared")),
  ],
  outdir: out,
  outbase: root,
  format: "esm",
  platform: "node",
  packages: "external",
  logLevel: "silent",
});

cpSync(
  join(root, "server/convex.generated.json"),
  join(out, "server/convex.generated.json"),
);
writeFileSync(join(out, "package.json"), '{"type":"module"}\n');
symlinkSync(join(root, "node_modules"), join(out, "node_modules"));

const bareJsonImport =
  /from\s+["'][^"']+\.json["'](?!\s+with\s*\{\s*type:\s*["']json["']\s*\})/;
for (const file of compiledFiles(out)) {
  const source = readFileSync(file, "utf8");
  if (bareJsonImport.test(source)) {
    console.error(
      `${relative(root, file)} imports JSON without a type: json attribute. Native Node refuses that import.`,
    );
    process.exit(1);
  }
}

const runner = join(out, "boot-check.mjs");
writeFileSync(
  runner,
  `import app from "./api/index.js";
import { convexEndpoints } from "./server/convexRuntime.js";
import generated from "./server/convex.generated.json" with { type: "json" };

const endpoints = convexEndpoints();
if (generated.siteUrl && endpoints.siteUrl !== generated.siteUrl.replace(/\\/$/, "")) {
  console.error("convex.generated.json siteUrl did not reach the server.");
  process.exit(1);
}
if (generated.cloudUrl && endpoints.cloudUrl !== generated.cloudUrl.replace(/\\/$/, "")) {
  console.error("convex.generated.json cloudUrl did not reach the server.");
  process.exit(1);
}

const server = app.listen(0, "127.0.0.1", async () => {
  const { port } = server.address();
  try {
    const extension = await fetch("http://127.0.0.1:" + port + "/api/extension");
    const workspace = await fetch("http://127.0.0.1:" + port + "/api/workspace");
    const extensionBody = await extension.json();
    const workspaceBody = await workspace.json();
    if (extension.status !== 200 || !Array.isArray(extensionBody.files)) {
      throw new Error("GET /api/extension returned " + extension.status);
    }
    if (workspace.status !== 200 || !Array.isArray(workspaceBody.subscriptions)) {
      throw new Error("GET /api/workspace returned " + workspace.status);
    }
    console.log(
      "Server started under " + process.version + " and answered /api/extension and /api/workspace.",
    );
    server.close();
  } catch (error) {
    console.error(error);
    server.close();
    process.exit(1);
  }
});
`,
);

const env = { ...process.env };
delete env.CONVEX_URL;
delete env.CONVEX_SITE_URL;
delete env.VERCEL;
const result = spawnSync(process.execPath, [runner], {
  cwd: out,
  env,
  stdio: "inherit",
});
rmSync(out, { recursive: true, force: true });
process.exit(result.status ?? 1);
