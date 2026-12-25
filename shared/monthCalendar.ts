import { billingEntries } from "./domain.js";
import {
  anchorDateInMonth,
  canCharge,
  chargeAmount,
  isCanceled,
  isEnded,
  isNotSubscription,
  isRemoved,
  isVerified,
} from "./ledger.js";
import type { Subscription } from "./types.js";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;

export type CalendarCharge = {
  id: string;
  sub: Subscription;
  date: string;
  amount: number | null;
  currency: Subscription["currency"];
  confirmed: boolean;
  paid: boolean;
  quiet: boolean;
  note?: string;
};

export type CalendarGap = {
  sub: Subscription;
  reason: string;
};

export type MonthCell = {
  date: string;
  day: number;
  inMonth: boolean;
};

export type MonthHeadline = {
  amount: number;
  caption: string;
  currency: Subscription["currency"] | null;
};

const monthName = (month: string) =>
  new Date(`${month}-01T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    timeZone: "UTC",
  });

export function addCalendarMonths(month: string, delta: number) {
  const [year, mon] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, mon - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

/** Monday-first grid covering the month, including leading and trailing days. */
export function monthCells(month: string): MonthCell[] {
  if (!MONTH.test(month)) return [];
  const [year, mon] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, mon - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const prevDays = new Date(Date.UTC(year, mon - 1, 0)).getUTCDate();
  const cells: MonthCell[] = [];
  for (let i = 0; i < lead; i++) {
    const day = prevDays - lead + i + 1;
    const date = new Date(Date.UTC(year, mon - 2, day));
    cells.push({
      date: date.toISOString().slice(0, 10),
      day,
      inMonth: false,
    });
  }
  for (let day = 1; day <= days; day++) {
    cells.push({
      date: `${month}-${String(day).padStart(2, "0")}`,
      day,
      inMonth: true,
    });
  }
  let next = 1;
  while (cells.length % 7 !== 0) {
    const date = new Date(Date.UTC(year, mon, next));
    cells.push({
      date: date.toISOString().slice(0, 10),
      day: next,
      inMonth: false,
    });
    next++;
  }
  return cells;
}

export function chargePaid(sub: Subscription, date: string) {
  return Boolean(
    sub.charges?.some(
      (charge) =>
        charge.date.slice(0, 10) === date && charge.currency === sub.currency,
    ),
  );
}

function quietNote(sub: Subscription, asOf: string): string | undefined {
  if (sub.status === "paused")
    return sub.resumeDate
      ? `Paused until ${sub.resumeDate}`
      : "Paused";
  if (!DATE.test(sub.nextBilling)) return "Billing date missing";
  if (sub.priceKnown === false || chargeAmount(sub, asOf) === null)
    return "Price not confirmed";
  if (sub.cycleKnown === false) return "Billing cycle not confirmed";
  if (!isVerified(sub)) return sub.verificationNote || "Unverified";
  if (sub.status === "trial") return "Trial";
  return undefined;
}

function projectedDate(sub: Subscription, month: string): string | null {
  if (!DATE.test(sub.nextBilling)) return null;
  if (sub.cycleKnown === false)
    return sub.nextBilling.slice(0, 7) === month ? sub.nextBilling : null;
  return anchorDateInMonth(sub, month);
}

function visibleStatus(sub: Subscription) {
  return (
    !isRemoved(sub) &&
    !isNotSubscription(sub) &&
    !isEnded(sub) &&
    !isCanceled(sub)
  );
}

/** Charges and quiet review rows that belong on the viewed month. */
export function calendarChargesInMonth(
  subs: Subscription[],
  month: string,
  asOf: string,
): CalendarCharge[] {
  if (!MONTH.test(month)) return [];
  const out: CalendarCharge[] = [];
  for (const sub of subs) {
    if (!visibleStatus(sub)) continue;

    for (const charge of sub.charges ?? []) {
      const date = charge.date.slice(0, 10);
      if (date.slice(0, 7) !== month) continue;
      out.push({
        id: `${sub.id}-paid-${charge.id}`,
        sub,
        date,
        amount: Number.isFinite(charge.amount) ? charge.amount : null,
        currency: charge.currency,
        confirmed: isVerified(sub) && Number.isFinite(charge.amount),
        paid: true,
        quiet: !isVerified(sub),
        note: isVerified(sub) ? undefined : quietNote(sub, asOf),
      });
    }

    if (sub.status === "paused") continue;
    if (!canCharge(sub) && sub.status !== "unconfirmed") continue;

    const entries =
      isVerified(sub) && chargeAmount(sub, asOf) !== null
        ? billingEntries(sub, month)
        : [];
    const projected = entries.length
      ? entries
      : (() => {
          const date = projectedDate(sub, month);
          return date ? [{ sub, date }] : [];
        })();

    for (const { sub: effective, date } of projected) {
      if (out.some((row) => row.sub.id === sub.id && row.date === date))
        continue;
      const amount = chargeAmount(effective, date);
      const confirmed =
        (effective.status === "active" || effective.status === "trial") &&
        isVerified(effective) &&
        amount !== null;
      out.push({
        id: `${effective.id}-${date}`,
        sub: effective,
        date,
        amount,
        currency: effective.currency,
        confirmed,
        paid: chargePaid(sub, date),
        quiet: !confirmed,
        note: confirmed ? undefined : quietNote(effective, date),
      });
    }
  }
  return out.sort(
    (a, b) => a.date.localeCompare(b.date) || a.sub.name.localeCompare(b.sub.name),
  );
}

export function monthHeadline(
  charges: CalendarCharge[],
  month: string,
  asOf: string,
): MonthHeadline {
  const current = asOf.slice(0, 7) === month;
  const counted = charges.filter((charge) => {
    if (!charge.confirmed || charge.amount === null) return false;
    if (current) return !charge.paid && charge.date >= asOf;
    return month > asOf.slice(0, 7) ? true : !charge.paid;
  });
  const currencies = [...new Set(counted.map((charge) => charge.currency))];
  return {
    amount: Number(
      counted.reduce((sum, charge) => sum + (charge.amount ?? 0), 0).toFixed(2),
    ),
    caption: current ? "Remaining this month" : `Due in ${monthName(month)}`,
    currency: currencies.length === 1 ? currencies[0] : currencies[0] ?? null,
  };
}

export function upcomingInMonth(
  charges: CalendarCharge[],
  month: string,
  asOf: string,
) {
  const current = asOf.slice(0, 7) === month;
  return charges.filter((charge) => {
    if (charge.date.slice(0, 7) !== month) return false;
    if (current) return charge.date >= asOf;
    return month >= asOf.slice(0, 7);
  });
}

export function calendarGaps(subs: Subscription[], asOf: string): CalendarGap[] {
  const gaps: CalendarGap[] = [];
  for (const sub of subs) {
    if (!visibleStatus(sub) || sub.status === "paused") {
      if (sub.status === "paused" && visibleStatus(sub))
        gaps.push({
          sub,
          reason: sub.resumeDate
            ? `Paused until ${sub.resumeDate}`
            : "Paused, no charge projected",
        });
      continue;
    }
    const note = quietNote(sub, asOf);
    if (note && note !== "Trial") gaps.push({ sub, reason: note });
  }
  return gaps;
}

export function chargesOnDay(charges: CalendarCharge[], date: string) {
  return charges.filter((charge) => charge.date === date);
}
