import type { Subscription } from "./types.js";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CHARGE_STATUSES = new Set(["active", "trial", "paused"]);

export const isRemoved = (s: Pick<Subscription, "removedAt">) =>
  Boolean(s.removedAt);

/** Verified rows with a known price and cycle. Missing prices stay unverified. */
export function isVerified(
  s: Pick<Subscription, "verification" | "status" | "priceKnown" | "cycleKnown">,
): boolean {
  if (s.verification === "unverified" || s.status === "unconfirmed")
    return false;
  if (s.priceKnown === false || s.cycleKnown === false) return false;
  return true;
}

export function isNotSubscription(s: Pick<Subscription, "status">) {
  return s.status === "not_subscription";
}

export function isCanceled(s: Pick<Subscription, "status">) {
  return (
    s.status === "cancel_pending" ||
    s.status === "canceled_with_access" ||
    s.status === "cancelled"
  );
}

export function isEnded(s: Pick<Subscription, "status">) {
  return s.status === "ended" || s.status === "expired" || s.status === "cancelled";
}

/** Active, trial, or paused, with a real billing anchor. Canceled, ended, and non-subscriptions have no further charge. */
export function canCharge(s: Subscription) {
  return !isRemoved(s) && CHARGE_STATUSES.has(s.status);
}

const dayInMonth = (year: number, month: number, day: number) =>
  `${year}-${String(month).padStart(2, "0")}-${String(Math.min(day, new Date(Date.UTC(year, month, 0)).getUTCDate())).padStart(2, "0")}`;

/** The charge date inside `month` implied by the stored anchor and cycle. Missing anchors return null. */
export function anchorDateInMonth(
  s: Pick<Subscription, "nextBilling" | "cycle" | "endDate">,
  month: string,
): string | null {
  if (!DATE.test(s.nextBilling) || !/^\d{4}-\d{2}$/.test(month)) return null;
  const [y, m] = month.split("-").map(Number),
    [sy, sm, sd] = s.nextBilling.split("-").map(Number);
  if (y < sy || (y === sy && m < sm) || (s.cycle === "yearly" && m !== sm))
    return null;
  const date = dayInMonth(y, m, sd);
  return s.endDate && date >= s.endDate ? null : date;
}

/** Next charge on or after `asOf`. A past anchor follows its known cadence; a missing date stays empty. */
export function nextChargeDate(s: Subscription, asOf: string): string | null {
  if (!canCharge(s) || !DATE.test(s.nextBilling)) return null;
  if (s.nextBilling >= asOf && (!s.endDate || s.nextBilling < s.endDate))
    return s.nextBilling;
  const start = new Date(`${asOf.slice(0, 7)}-01T00:00:00Z`);
  for (let i = 0; i < 25; i++) {
    const date = anchorDateInMonth(s, start.toISOString().slice(0, 7));
    if (date && date >= asOf) return date;
    start.setUTCMonth(start.getUTCMonth() + 1);
  }
  return null;
}

/** Amount due on a charge date. Null when the current amount was not observed, including an open promo with no charged price. */
export function chargeAmount(
  s: Subscription,
  asOf = new Date().toISOString().slice(0, 10),
): number | null {
  if (s.priceKnown === false || s.cycleKnown === false) return null;
  if (!Number.isFinite(s.price) || s.price < 0) return null;
  const promo = s.promo;
  if (!promo) return s.price;
  const promoOver = Boolean(promo.endsOn && promo.endsOn < asOf);
  if (promoOver) return s.price;
  if (promo.chargedPrice === undefined) return null;
  if (!Number.isFinite(promo.chargedPrice) || promo.chargedPrice < 0)
    return null;
  return promo.chargedPrice;
}

export function monthlyCharge(
  s: Subscription,
  asOf = new Date().toISOString().slice(0, 10),
): number | null {
  const amount = chargeAmount(s, asOf);
  if (amount === null) return null;
  return amount / (s.cycle === "yearly" ? 12 : 1);
}

function spendStatus(s: Subscription, asOf: string) {
  return (
    !isRemoved(s) &&
    (s.status === "active" || s.status === "trial") &&
    (!s.endDate || s.endDate >= asOf)
  );
}

/** Confirmed monthly equivalent. Skips unverified, unknown prices, paused, canceled, ended, and non-subscriptions. */
export function confirmedMonthly(subs: Subscription[], asOf: string) {
  return subs.reduce((sum, s) => {
    if (!spendStatus(s, asOf) || !isVerified(s)) return sum;
    const amount = monthlyCharge(s, asOf);
    return amount === null ? sum : sum + amount;
  }, 0);
}

/** Known prices on active or trial rows that are explicitly unverified. Not part of the confirmed total. */
export function unverifiedMonthly(subs: Subscription[], asOf: string) {
  return subs.reduce((sum, s) => {
    if (!spendStatus(s, asOf) || s.verification !== "unverified") return sum;
    if (s.priceKnown === false || s.cycleKnown === false) return sum;
    const amount = monthlyCharge(s, asOf);
    return amount === null ? sum : sum + amount;
  }, 0);
}

export function countsTowardConfirmed(s: Subscription, asOf: string) {
  return (
    spendStatus(s, asOf) && isVerified(s) && monthlyCharge(s, asOf) !== null
  );
}

/** Calendar and scheduled totals: a real confirmed charge, never a canceled or unknown one. */
export function projectsCharge(s: Subscription, asOf: string) {
  return canCharge(s) && isVerified(s) && chargeAmount(s, asOf) !== null;
}

export type UpcomingCharge = {
  sub: Subscription;
  date: string;
  amount: number | null;
  confirmed: boolean;
};

export function addDays(date: string, days: number) {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Charges in the next `days` days. Canceled, ended, expired, and non-subscriptions are left out. */
export function upcomingCharges(
  subs: Subscription[],
  days: number,
  asOf: string,
): UpcomingCharge[] {
  const end = addDays(asOf, days);
  return subs
    .flatMap((sub) => {
      const date = nextChargeDate(sub, asOf);
      if (!date || date > end) return [];
      const amount = chargeAmount(sub, asOf);
      return [
        {
          sub,
          date,
          amount,
          confirmed: isVerified(sub) && amount !== null,
        },
      ];
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.sub.name.localeCompare(b.sub.name));
}

export function needsCall(subs: Subscription[]) {
  return subs.filter((s) => s.needsCall && !s.removedAt);
}

export function paymentLabelError(label: string): string | undefined {
  const digits = label.replace(/\D/g, "");
  if (digits.length >= 12)
    return "Use a display label such as “Amex Gold ••1003”, never a full card number.";
  if (/\d(?:[ -]*\d){11,}/.test(label))
    return "Use a display label such as “Amex Gold ••1003”, never a full card number.";
  return undefined;
}

export function statusText(s: Pick<Subscription, "status">) {
  switch (s.status) {
    case "trial":
      return "Trial";
    case "paused":
      return "Paused";
    case "cancel_pending":
    case "canceled_with_access":
      return "Canceled, access remains";
    case "cancelled":
    case "ended":
      return "Ended";
    case "expired":
      return "Expired";
    case "not_subscription":
      return "Not a subscription";
    case "unconfirmed":
      return "Unconfirmed";
    default:
      return "Active";
  }
}
