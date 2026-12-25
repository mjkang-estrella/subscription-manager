import assert from "node:assert/strict";
import test from "node:test";
import {
  redactSecret,
  runtimeConfigFromEnv,
  siteUrlFromCloud,
} from "../shared/convexUrls.js";

test("the HTTP actions origin is derived from the cloud origin", () => {
  assert.equal(
    siteUrlFromCloud("https://happy-otter-123.convex.cloud"),
    "https://happy-otter-123.convex.site",
  );
  assert.equal(
    siteUrlFromCloud("https://happy-otter-123.convex.cloud/"),
    "https://happy-otter-123.convex.site",
  );
  assert.equal(siteUrlFromCloud("https://example.com"), "");
  assert.equal(siteUrlFromCloud(""), "");
});

test("explicit URLs win over the ones injected by a Convex deploy", () => {
  const resolved = runtimeConfigFromEnv({
    FOLIO_EXPLICIT_CONVEX_URL: "https://kept.convex.cloud",
    FOLIO_EXPLICIT_CONVEX_SITE_URL: "https://kept.example/site",
    CONVEX_URL: "https://deployed.convex.cloud",
    VITE_CONVEX_SITE_URL: "https://deployed.convex.site",
  });
  assert.deepEqual(resolved, {
    cloudUrl: "https://kept.convex.cloud",
    siteUrl: "https://kept.example/site",
  });
});

test("a deploy URL fills in both origins when none were set on Vercel", () => {
  const resolved = runtimeConfigFromEnv({
    CONVEX_URL: "https://happy-otter-123.convex.cloud/",
    VITE_CONVEX_SITE_URL: "https://happy-otter-123.convex.site",
  });
  assert.deepEqual(resolved, {
    cloudUrl: "https://happy-otter-123.convex.cloud",
    siteUrl: "https://happy-otter-123.convex.site",
  });
});

test("build output cannot keep the bridge secret", () => {
  const secret = "bridge-secret-value-0123456789";
  const logged = `Successfully set CONVEX_BRIDGE_SECRET to ${secret}`;
  assert.equal(redactSecret(logged, secret).includes(secret), false);
  assert.match(redactSecret(logged, secret), /\[redacted\]/);
});
