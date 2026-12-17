/** Cloud and HTTP-action origins for one Convex deployment. */
export type ConvexEndpoints = {
  cloudUrl: string;
  siteUrl: string;
};

const trimOrigin = (value: string | undefined) =>
  (value ?? "").trim().replace(/\/$/, "");

/** `https://name.convex.cloud` → `https://name.convex.site`. Other hosts stay unresolved. */
export function siteUrlFromCloud(cloud: string): string {
  const trimmed = trimOrigin(cloud);
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed);
    if (!url.hostname.endsWith(".convex.cloud")) return "";
    url.hostname = url.hostname.replace(/\.convex\.cloud$/, ".convex.site");
    return url.origin;
  } catch {
    return "";
  }
}

/**
 * Explicit URLs win. Otherwise use the URL the Convex deploy injected, and
 * derive the HTTP-actions origin from the cloud origin when it was not set.
 */
export function runtimeConfigFromEnv(
  env: Record<string, string | undefined>,
): ConvexEndpoints {
  const cloud = trimOrigin(
    env.FOLIO_EXPLICIT_CONVEX_URL || env.CONVEX_URL,
  );
  const site = trimOrigin(
    env.FOLIO_EXPLICIT_CONVEX_SITE_URL ||
      siteUrlFromCloud(cloud) ||
      env.CONVEX_SITE_URL ||
      env.VITE_CONVEX_SITE_URL,
  );
  return { cloudUrl: cloud, siteUrl: site };
}

/** Remove a secret from command output. Empty secrets are left alone. */
export function redactSecret(text: string, secret: string) {
  if (!secret) return text;
  return text.split(secret).join("[redacted]");
}
