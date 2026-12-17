import { assistantPatchSchema, type AssistantPatch } from "../shared/fields.js";
import { paymentLabelError } from "../shared/ledger.js";
import { mergeAgentSubscriptions } from "../shared/present.js";
import type { PublicSubscription } from "../shared/syncApi.js";
import type { Subscription, Workspace } from "../shared/types.js";
import { convexEndpoints } from "./convexRuntime.js";
import { load } from "./store.js";

export function convexConfigured() {
  return Boolean(
    convexEndpoints().siteUrl &&
      (process.env.CONVEX_BRIDGE_SECRET ?? "").length >= 16,
  );
}

function site() {
  return convexEndpoints().siteUrl;
}

async function bridge(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${process.env.CONVEX_BRIDGE_SECRET}`);
  if (init.body) headers.set("content-type", "application/json");
  return fetch(`${site()}${path}`, { ...init, headers });
}

export async function mintSyncToken(workspaceId: string) {
  const response = await bridge("/sync/admin/token", {
    method: "POST",
    body: JSON.stringify({ workspaceId }),
  });
  if (!response.ok) throw new Error("The sync key could not be created.");
  const body = (await response.json()) as { token?: string };
  if (!body.token || !/^[a-f0-9]{64}$/.test(body.token))
    throw new Error("The sync key could not be created.");
  return body.token;
}

export async function revokeSyncToken(workspaceId: string) {
  if (!convexConfigured()) return;
  const response = await bridge("/sync/admin/token", {
    method: "DELETE",
    body: JSON.stringify({ workspaceId }),
  });
  if (!response.ok) throw new Error("The sync key could not be turned off.");
}

export async function loadPresented(workspaceId: string) {
  return withAgentSubscriptions(workspaceId, await load(workspaceId));
}

export async function withAgentSubscriptions(
  workspaceId: string,
  data: Workspace,
): Promise<Workspace> {
  if (data.mode !== "personal" || !convexConfigured()) return data;
  try {
    const response = await bridge(
      `/sync/admin/subscriptions?workspaceId=${encodeURIComponent(workspaceId)}`,
    );
    if (!response.ok) return data;
    const body = (await response.json()) as {
      subscriptions?: PublicSubscription[];
    };
    if (!Array.isArray(body.subscriptions)) return data;
    return {
      ...data,
      subscriptions: mergeAgentSubscriptions(
        data.subscriptions,
        body.subscriptions,
      ),
    };
  } catch {
    return data;
  }
}

export async function pushAgentRow(workspaceId: string, sub: Subscription) {
  if (!convexConfigured() || !sub.externalId || sub.source === "Demo") return;
  const response = await bridge("/sync/admin/subscriptions", {
    method: "POST",
    body: JSON.stringify({
      workspaceId,
      mode: "upsert",
      subscriptions: [subscriptionToAgent(sub)],
    }),
  });
  if (!response.ok) throw new Error("The synced copy could not be updated.");
}

export async function removeAgentRow(workspaceId: string, externalId: string) {
  if (!convexConfigured()) return;
  const response = await bridge("/sync/admin/subscriptions", {
    method: "POST",
    body: JSON.stringify({ workspaceId, delete: [externalId] }),
  });
  if (!response.ok) throw new Error("The synced copy could not be removed.");
}

export async function fetchProof(workspaceId: string, storageId: string) {
  if (!convexConfigured()) return null;
  const response = await bridge(
    `/sync/admin/proof?workspaceId=${encodeURIComponent(workspaceId)}&storageId=${encodeURIComponent(storageId)}`,
  );
  if (!response.ok) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  return {
    bytes,
    type: response.headers.get("content-type") || "application/octet-stream",
  };
}

function subscriptionToAgent(sub: Subscription) {
  return {
    externalId: sub.externalId,
    name: sub.name,
    ...(sub.domain ? { domain: sub.domain } : {}),
    ...(sub.plan ? { plan: sub.plan } : {}),
    ...(sub.priceKnown === false ? {} : { price: sub.price }),
    currency: sub.currency,
    ...(sub.cycleKnown === false ? {} : { cycle: sub.cycle }),
    ...(sub.nextBilling ? { nextBilling: sub.nextBilling } : {}),
    ...(sub.category !== "Unspecified" ? { category: sub.category } : {}),
    status: sub.status,
    ...(sub.endDate ? { endDate: sub.endDate } : {}),
    ...(sub.resumeDate ? { resumeDate: sub.resumeDate } : {}),
    verification:
      sub.verification ??
      (sub.priceKnown === false || sub.status === "unconfirmed"
        ? "unverified"
        : "verified"),
    ...(sub.verificationNote ? { verificationNote: sub.verificationNote } : {}),
    ...(sub.paymentLabel ? { paymentLabel: sub.paymentLabel } : {}),
    ...(sub.sources ? { sources: sub.sources } : {}),
    ...(sub.cancelPath ? { cancelPath: sub.cancelPath } : {}),
    ...(sub.cancelUrl ? { cancelUrl: sub.cancelUrl } : {}),
    ...(sub.proof ? { proof: sub.proof } : {}),
    ...(sub.promo ? { promo: sub.promo } : {}),
    ...(sub.history ? { history: sub.history } : {}),
    ...(sub.needsCall ? { needsCall: true } : {}),
    ...(sub.needsCallReason ? { needsCallReason: sub.needsCallReason } : {}),
    ...(sub.notes ? { notes: sub.notes } : {}),
    ...(sub.billingNote ? { billingNote: sub.billingNote } : {}),
  };
}

export function readAssistantPatch(body: unknown) {
  return assistantPatchSchema.parse(body);
}

export function applyAssistant(sub: Subscription, patch: AssistantPatch) {
  if (patch.paymentLabel) {
    const error = paymentLabelError(patch.paymentLabel);
    if (error) throw new Error(error);
    sub.paymentLabel = patch.paymentLabel;
  } else if (patch.paymentLabel === "") delete sub.paymentLabel;
  if (patch.status) sub.status = patch.status;
  if (patch.resumeDate) sub.resumeDate = patch.resumeDate;
  if (patch.endDate) sub.endDate = patch.endDate;
  if (patch.verification) sub.verification = patch.verification;
  if (patch.verificationNote) sub.verificationNote = patch.verificationNote;
  else if ("verificationNote" in patch) delete sub.verificationNote;
  if (patch.sources) sub.sources = patch.sources;
  if (patch.cancelPath) sub.cancelPath = patch.cancelPath;
  else if ("cancelPath" in patch) delete sub.cancelPath;
  if (patch.cancelUrl) sub.cancelUrl = patch.cancelUrl;
  else if (patch.cancelUrl === "") delete sub.cancelUrl;
  if (patch.proof) sub.proof = patch.proof.map((item) => {
    const { imageBase64: _drop, ...rest } = item;
    return { ...rest, id: rest.id || crypto.randomUUID() };
  });
  if (patch.promo) sub.promo = patch.promo;
  else if (patch.promo === null) delete sub.promo;
  if (patch.history) sub.history = patch.history;
  if (patch.historyNote) {
    sub.history = [
      ...(sub.history ?? []),
      { at: new Date().toISOString(), note: patch.historyNote },
    ];
  }
  if (patch.needsCall === true) {
    sub.needsCall = true;
    if (patch.needsCallReason) sub.needsCallReason = patch.needsCallReason;
  } else if (patch.needsCall === false) {
    sub.needsCall = false;
    delete sub.needsCallReason;
  } else if (patch.needsCallReason) sub.needsCallReason = patch.needsCallReason;
  if (patch.externalId) sub.externalId = patch.externalId;
  if (patch.priceUnknown === true) sub.priceKnown = false;
  if (patch.cycleKnown !== undefined) sub.cycleKnown = patch.cycleKnown;
  if (patch.billingNote) sub.billingNote = patch.billingNote;
  else if ("billingNote" in patch) delete sub.billingNote;
}
