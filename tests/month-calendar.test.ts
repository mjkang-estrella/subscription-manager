import assert from "node:assert/strict";
import test from "node:test";
import {
  calendarChargesInMonth,
  calendarGaps,
  chargePaid,
  monthCells,
  monthHeadline,
  upcomingInMonth,
} from "../shared/monthCalendar.js";
import type { Subscription } from "../shared/types.js";

const asOf = "2026-12-17";

function sub(
  patch: Partial<Subscription> & Pick<Subscription, "id" | "name" | "status">,
): Subscription {
  return {
    domain: "example.com",
    plan: "Pro",
    price: 10,
    currency: "USD",
    cycle: "monthly",
    nextBilling: "2026-12-20",
    category: "Productivity",
    color: "#607d70",
    icon: "S",
    source: "Manual",
    evidence: [],
    notes: "",
    createdAt: "2026-01-01T00:00:00.000Z",
    verification: "verified",
    charges: [],
    ...patch,
  };
}

test("Monday-first grids keep month-end days and clamp a 31st into February", () => {
  const december = monthCells("2026-12");
  assert.equal(december[0].date, "2026-11-30");
  assert.equal(december[0].inMonth, false);
  assert.equal(december.find((cell) => cell.date === "2026-12-01")?.inMonth, true);
  assert.equal(december.at(-1)?.date, "2027-01-03");
  const yearly = sub({
    id: "annual",
    name: "Annual",
    status: "active",
    cycle: "yearly",
    nextBilling: "2026-01-31",
    price: 96,
  });
  assert.equal(
    calendarChargesInMonth([yearly], "2027-01", asOf)[0]?.date,
    "2027-01-31",
  );
  const monthly = sub({
    id: "month-end",
    name: "Month end",
    status: "active",
    nextBilling: "2026-01-31",
  });
  assert.equal(
    calendarChargesInMonth([monthly], "2026-02", "2026-02-01")[0]?.date,
    "2026-02-28",
  );
});

test("future months project monthly and annual charges from the stored cycle", () => {
  const rows = [
    sub({
      id: "stream",
      name: "Stream",
      status: "active",
      nextBilling: "2026-12-18",
      price: 12.99,
    }),
    sub({
      id: "annual",
      name: "Annual",
      status: "active",
      cycle: "yearly",
      nextBilling: "2026-03-04",
      price: 48,
    }),
  ];
  const january = calendarChargesInMonth(rows, "2027-01", asOf);
  assert.deepEqual(
    january.map((row) => [row.sub.name, row.date, row.amount]),
    [["Stream", "2027-01-18", 12.99]],
  );
  const march = calendarChargesInMonth(rows, "2027-03", asOf);
  assert.deepEqual(
    march.map((row) => [row.sub.name, row.date]),
    [
      ["Annual", "2027-03-04"],
      ["Stream", "2027-03-18"],
    ],
  );
});

test("remaining totals skip paid, canceled, expired, unverified, and paused rows", () => {
  const rows = [
    sub({
      id: "soon",
      name: "Soon",
      status: "active",
      nextBilling: "2026-12-18",
      price: 12.99,
    }),
    sub({
      id: "paid",
      name: "Paid",
      status: "active",
      nextBilling: "2026-12-09",
      price: 8,
      charges: [
        {
          id: "c1",
          date: "2026-12-09",
          amount: 8,
          currency: "USD",
          source: "Manual",
        },
      ],
    }),
    sub({
      id: "trial",
      name: "Trial",
      status: "trial",
      nextBilling: "2026-12-21",
      price: 5,
    }),
    sub({
      id: "unverified",
      name: "Guess",
      status: "active",
      verification: "unverified",
      nextBilling: "2026-12-22",
      price: 20,
    }),
    sub({
      id: "paused",
      name: "Paused",
      status: "paused",
      nextBilling: "2026-12-23",
      price: 15,
      resumeDate: "2027-01-04",
    }),
    sub({
      id: "cancel",
      name: "Canceled",
      status: "canceled_with_access",
      nextBilling: "2026-12-24",
      endDate: "2026-12-30",
      price: 30,
    }),
    sub({
      id: "expired",
      name: "Expired",
      status: "expired",
      nextBilling: "2026-12-26",
      price: 9,
    }),
    sub({
      id: "other",
      name: "Credits",
      status: "not_subscription",
      nextBilling: "2026-12-27",
      price: 50,
    }),
    sub({
      id: "noprice",
      name: "No price",
      status: "active",
      priceKnown: false,
      nextBilling: "2026-12-28",
      price: 99,
    }),
  ];
  const december = calendarChargesInMonth(rows, "2026-12", asOf);
  const headline = monthHeadline(december, "2026-12", asOf);
  assert.equal(headline.caption, "Remaining this month");
  assert.equal(headline.amount, 17.99);
  assert.equal(
    december.find((row) => row.sub.id === "paid")?.paid,
    true,
  );
  assert.equal(
    december.find((row) => row.sub.id === "soon")?.paid,
    false,
  );
  assert.equal(
    december.some((row) => row.sub.id === "cancel" || row.sub.id === "expired"),
    false,
  );
  assert.equal(
    december.find((row) => row.sub.id === "unverified")?.confirmed,
    false,
  );
  assert.equal(
    december.find((row) => row.sub.id === "noprice")?.amount,
    null,
  );
  const january = monthHeadline(
    calendarChargesInMonth(rows, "2027-01", asOf),
    "2027-01",
    asOf,
  );
  assert.equal(january.caption, "Due in January");
  assert.equal(january.amount, 25.99);
});

test("a passed date is unpaid until a recorded charge supports it", () => {
  const row = sub({
    id: "late",
    name: "Late",
    status: "active",
    nextBilling: "2026-12-09",
    price: 11,
  });
  assert.equal(chargePaid(row, "2026-12-09"), false);
  const unpaid = calendarChargesInMonth([row], "2026-12", asOf);
  assert.equal(unpaid[0]?.paid, false);
  assert.equal(monthHeadline(unpaid, "2026-12", asOf).amount, 0);
  const paid = calendarChargesInMonth(
    [
      {
        ...row,
        charges: [
          {
            id: "paid",
            date: "2026-12-09",
            amount: 11,
            currency: "USD",
            source: "CSV",
          },
        ],
      },
    ],
    "2026-12",
    asOf,
  );
  assert.equal(paid[0]?.paid, true);
});

test("several charges can share a day and gaps stay out of the confirmed list", () => {
  const rows = [
    sub({
      id: "one",
      name: "One",
      status: "active",
      nextBilling: "2026-12-18",
      price: 4,
    }),
    sub({
      id: "two",
      name: "Two",
      status: "active",
      nextBilling: "2026-12-18",
      price: 6,
    }),
    sub({
      id: "nodate",
      name: "No date",
      status: "active",
      nextBilling: "",
    }),
  ];
  const december = calendarChargesInMonth(rows, "2026-12", asOf);
  assert.equal(december.filter((row) => row.date === "2026-12-18").length, 2);
  assert.equal(monthHeadline(december, "2026-12", asOf).amount, 10);
  assert.deepEqual(
    upcomingInMonth(december, "2026-12", asOf).map((row) => row.sub.name),
    ["One", "Two"],
  );
  assert.equal(
    calendarGaps(rows, asOf).some((gap) => gap.sub.id === "nodate"),
    true,
  );
});
