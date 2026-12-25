import generated from "./convex.generated.json" with { type: "json" };
import { runtimeConfigFromEnv } from "../shared/convexUrls.js";

/** Env vars win. The file is written by the Vercel build when Convex deploys. */
export function convexEndpoints() {
  return runtimeConfigFromEnv({
    FOLIO_EXPLICIT_CONVEX_URL: process.env.CONVEX_URL,
    FOLIO_EXPLICIT_CONVEX_SITE_URL: process.env.CONVEX_SITE_URL,
    CONVEX_URL: generated.cloudUrl,
    VITE_CONVEX_SITE_URL: generated.siteUrl,
  });
}
