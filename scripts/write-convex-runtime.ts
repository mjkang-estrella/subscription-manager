import { writeFileSync } from "node:fs";
import { runtimeConfigFromEnv } from "../shared/convexUrls.js";

const config = runtimeConfigFromEnv(process.env);
writeFileSync(
  new URL("../server/convex.generated.json", import.meta.url),
  `${JSON.stringify(config, null, 2)}\n`,
);
if (config.siteUrl)
  console.log(`Convex sync endpoint: ${config.siteUrl}/sync/subscriptions`);
else console.log("Convex sync URLs were not available; the app build continues.");
