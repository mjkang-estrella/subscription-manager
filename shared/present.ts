import type { PublicSubscription } from "./syncApi.js";
import type { Subscription } from "./types.js";

/** Turns an agent row into a Folio subscription. Missing prices and dates stay empty. */
export function agentToSubscription(row: PublicSubscription): Subscription {
  const priceKnown = row.price !== undefined;
  const cycleKnown = row.cycle !== undefined;
  return {
    id: `agent:${row.externalId}`,
    externalId: row.externalId,
    name: row.name,
    domain: row.domain ?? "",
    plan: row.plan ?? "",
    price: row.price ?? 0,
    priceKnown,
    currency: row.currency ?? "USD",
    cycle: row.cycle ?? "monthly",
    cycleKnown,
    nextBilling: row.nextBilling ?? "",
    category: row.category ?? "Unspecified",
    color: "#607d70",
    icon: row.name[0]?.toUpperCase() || "?",
    status: row.status,
    ...(row.endDate ? { endDate: row.endDate } : {}),
    ...(row.resumeDate ? { resumeDate: row.resumeDate } : {}),
    verification: row.verification,
    ...(row.verificationNote ? { verificationNote: row.verificationNote } : {}),
    ...(row.paymentLabel ? { paymentLabel: row.paymentLabel } : {}),
    ...(row.sources ? { sources: row.sources } : {}),
    ...(row.cancelPath ? { cancelPath: row.cancelPath } : {}),
    ...(row.cancelUrl ? { cancelUrl: row.cancelUrl } : {}),
    ...(row.proof
      ? {
          proof: row.proof.map((item) => ({
            id: item.id || `proof-${row.externalId}`,
            type: item.type,
            label: item.label,
            ...(item.date ? { date: item.date } : {}),
            ...(item.url ? { url: item.url } : {}),
            ...(item.excerpt ? { excerpt: item.excerpt } : {}),
            ...(item.storageId ? { storageId: item.storageId } : {}),
          })),
        }
      : {}),
    ...(row.promo ? { promo: row.promo } : {}),
    ...(row.history ? { history: row.history } : {}),
    ...(row.needsCall ? { needsCall: true } : {}),
    ...(row.needsCallReason ? { needsCallReason: row.needsCallReason } : {}),
    ...(row.removedAt ? { removedAt: row.removedAt } : {}),
    ...(row.billingNote ? { billingNote: row.billingNote } : {}),
    agentUpdatedAt: row.updatedAt,
    source: "Agent",
    evidence: [],
    notes: row.notes ?? "",
    createdAt: row.createdAt,
  };
}

/**
 * Agent rows win on their external id. Manual rows without an external id stay.
 * Agent rows missing from a successful sync response are dropped.
 */
export function mergeAgentSubscriptions(
  local: Subscription[],
  remote: PublicSubscription[],
): Subscription[] {
  const remoteSubs = remote.map(agentToSubscription);
  const localByExternal = new Map(
    local.filter((s) => s.externalId).map((s) => [s.externalId!, s]),
  );
  const used = new Set<string>();
  const merged: Subscription[] = [];
  for (const remoteSub of remoteSubs) {
    const existing = localByExternal.get(remoteSub.externalId!);
    if (existing) {
      used.add(existing.id);
      merged.push({
        ...existing,
        ...remoteSub,
        id: existing.id,
        evidence: existing.evidence,
        charges: existing.charges,
        offers: existing.offers,
        research: existing.research,
        alerts: existing.alerts,
        source: existing.source === "Demo" ? existing.source : remoteSub.source,
      });
    } else merged.push(remoteSub);
  }
  for (const sub of local) {
    if (used.has(sub.id)) continue;
    if (sub.externalId && sub.source === "Agent") continue;
    if (sub.externalId && remoteSubs.some((s) => s.externalId === sub.externalId))
      continue;
    merged.push(sub);
  }
  return merged;
}
