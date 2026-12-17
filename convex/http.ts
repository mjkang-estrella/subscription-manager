import { httpRouter, httpActionGeneric, anyApi } from "convex/server";
import { bearerToken, newSyncToken, sha256Hex } from "../shared/syncApi.js";

const api = anyApi;
const http = httpRouter();

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function safeEqual(a: string, b: string) {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  if (left.length !== right.length || left.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i];
  return diff === 0;
}

function bridgeAuthorized(request: Request) {
  const expected = process.env.CONVEX_BRIDGE_SECRET ?? "";
  if (expected.length < 16) return false;
  const header = request.headers.get("authorization") ?? "";
  const presented = header.startsWith("Bearer ") ? header.slice(7) : "";
  return safeEqual(presented, expected);
}

async function readJson(request: Request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function workspaceFromRequest(
  ctx: { runQuery: (ref: unknown, args: { tokenHash: string }) => Promise<string | null> },
  request: Request,
) {
  const token = bearerToken(request.headers.get("authorization"));
  if (!token) return null;
  return await ctx.runQuery(api.sync.workspaceForHash, {
    tokenHash: await sha256Hex(token),
  });
}

http.route({
  path: "/sync/subscriptions",
  method: "GET",
  handler: httpActionGeneric(async (ctx, request) => {
    const workspaceId = await workspaceFromRequest(ctx as never, request);
    if (!workspaceId) return json(401, { error: "This sync key is invalid or has been revoked." });
    const body = await ctx.runQuery(api.sync.readForWorkspace, { workspaceId });
    return json(200, body);
  }),
});

http.route({
  path: "/sync/subscriptions",
  method: "POST",
  handler: httpActionGeneric(async (ctx, request) => {
    const workspaceId = await workspaceFromRequest(ctx as never, request);
    if (!workspaceId)
      return json(401, { error: "This sync key is invalid or has been revoked." });
    const body = await readJson(request);
    if (!body) return json(400, { error: "Send a JSON object." });
    const prepared = await storeImages(ctx as never, workspaceId, body);
    const result = await ctx.runMutation(api.sync.applyForWorkspace, {
      workspaceId,
      body: prepared,
    });
    return json(result.status, result.body);
  }),
});

http.route({
  path: "/sync/admin/token",
  method: "POST",
  handler: httpActionGeneric(async (ctx, request) => {
    if (!bridgeAuthorized(request))
      return json(401, { error: "Bridge key was rejected." });
    const body = (await readJson(request)) as { workspaceId?: unknown } | null;
    if (!body || typeof body.workspaceId !== "string" || !body.workspaceId)
      return json(400, { error: "workspaceId is required." });
    const token = newSyncToken();
    await ctx.runMutation(api.sync.storeTokenHash, {
      workspaceId: body.workspaceId,
      tokenHash: await sha256Hex(token),
    });
    return json(200, { token });
  }),
});

http.route({
  path: "/sync/admin/token",
  method: "DELETE",
  handler: httpActionGeneric(async (ctx, request) => {
    if (!bridgeAuthorized(request))
      return json(401, { error: "Bridge key was rejected." });
    const body = (await readJson(request)) as { workspaceId?: unknown } | null;
    if (!body || typeof body.workspaceId !== "string" || !body.workspaceId)
      return json(400, { error: "workspaceId is required." });
    await ctx.runMutation(api.sync.revokeForWorkspace, {
      workspaceId: body.workspaceId,
    });
    return json(200, { ok: true });
  }),
});

http.route({
  path: "/sync/admin/subscriptions",
  method: "GET",
  handler: httpActionGeneric(async (ctx, request) => {
    if (!bridgeAuthorized(request))
      return json(401, { error: "Bridge key was rejected." });
    const workspaceId = new URL(request.url).searchParams.get("workspaceId");
    if (!workspaceId) return json(400, { error: "workspaceId is required." });
    const body = await ctx.runQuery(api.sync.readForWorkspace, { workspaceId });
    return json(200, body);
  }),
});

http.route({
  path: "/sync/admin/subscriptions",
  method: "POST",
  handler: httpActionGeneric(async (ctx, request) => {
    if (!bridgeAuthorized(request))
      return json(401, { error: "Bridge key was rejected." });
    const body = (await readJson(request)) as { workspaceId?: unknown } | null;
    if (!body || typeof body.workspaceId !== "string")
      return json(400, { error: "workspaceId is required." });
    const { workspaceId, ...rest } = body;
    const prepared = await storeImages(ctx as never, workspaceId, rest);
    const result = await ctx.runMutation(api.sync.applyForWorkspace, {
      workspaceId,
      body: prepared,
    });
    return json(result.status, result.body);
  }),
});

http.route({
  path: "/sync/admin/proof",
  method: "GET",
  handler: httpActionGeneric(async (ctx, request) => {
    if (!bridgeAuthorized(request))
      return json(401, { error: "Bridge key was rejected." });
    const url = new URL(request.url);
    const workspaceId = url.searchParams.get("workspaceId");
    const storageId = url.searchParams.get("storageId");
    if (!workspaceId || !storageId)
      return json(400, { error: "workspaceId and storageId are required." });
    const owner = await ctx.runQuery(api.sync.proofWorkspace, { storageId });
    if (owner !== workspaceId) return json(404, { error: "Screenshot not found." });
    const blob = await ctx.storage.get(storageId);
    if (!blob) return json(404, { error: "Screenshot not found." });
    return new Response(blob, {
      headers: {
        "content-type": blob.type || "application/octet-stream",
        "cache-control": "private, no-store",
      },
    });
  }),
});

type ImageCtx = {
  storage: { store(blob: Blob): Promise<string> };
  runMutation: (ref: unknown, args: { workspaceId: string; storageId: string }) => Promise<unknown>;
};

async function storeImages(
  ctx: ImageCtx,
  workspaceId: string,
  body: unknown,
) {
  if (!body || typeof body !== "object" || !("subscriptions" in body)) return body;
  const copy = structuredClone(body) as {
    subscriptions?: Array<{ proof?: Array<Record<string, unknown>> }>;
  };
  for (const row of copy.subscriptions ?? []) {
    for (const item of row.proof ?? []) {
      if (typeof item.imageBase64 !== "string") continue;
      const decoded = decodeImage(item.imageBase64);
      if (typeof decoded === "string") continue;
      const copy = new ArrayBuffer(decoded.bytes.byteLength);
      new Uint8Array(copy).set(decoded.bytes);
      const storageId = await ctx.storage.store(
        new Blob([copy], { type: decoded.type }),
      );
      await ctx.runMutation(api.sync.rememberProof, { workspaceId, storageId });
      item.storageId = storageId;
      delete item.imageBase64;
      if (!item.id) item.id = crypto.randomUUID();
    }
  }
  return copy;
}

function decodeImage(input: string): { bytes: Uint8Array; type: string } | string {
  const data = /^data:([^;]+);base64,(.*)$/s.exec(input.trim());
  const type = data?.[1] || "image/png";
  if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(type))
    return "type";
  const raw = (data ? data[2] : input.trim()).replace(/\s/g, "");
  if (raw.length > 2_000_000 || raw.length % 4 !== 0) return "size";
  try {
    const bin = atob(raw);
    if (bin.length > 1_500_000) return "size";
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes, type };
  } catch {
    return "decode";
  }
}

export default http;
