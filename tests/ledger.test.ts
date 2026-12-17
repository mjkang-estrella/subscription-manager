import assert from "node:assert/strict";
import test from "node:test";
import { exportBackup, importBackup } from "../shared/backup.js";
import { createWorkspace } from "../shared/domain.js";
import {
  confirmedMonthly,
  unverifiedMonthly,
  upcomingCharges,
} from "../shared/ledger.js";
import type { Subscription } from "../shared/types.js";

const asOf = "2026-12-17";

function sub(patch: Partial<Subscription> & Pick<Subscription, "id" | "name" | "status">): Subscription {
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
    ...patch,
  };
}

test("confirmed totals skip unverified, canceled, ended, and non-subscriptions", () => {
  const rows = [
    sub({ id: "a", name: "Active", status: "active", price: 10 }),
    sub({ id: "t", name: "Trial", status: "trial", price: 5 }),
    sub({
      id: "u",
      name: "Unverified",
      status: "active",
      price: 20,
      verification: "unverified",
    }),
    sub({
      id: "c",
      name: "Canceled",
      status: "canceled_with_access",
      price: 30,
      endDate: "2026-12-24",
    }),
    sub({ id: "e", name: "Ended", status: "ended", price: 40 }),
    sub({ id: "x", name: "Expired", status: "expired", price: 8 }),
    sub({
      id: "n",
      name: "Credits",
      status: "not_subscription",
      price: 50,
    }),
    sub({ id: "p", name: "Paused", status: "paused", price: 15 }),
    sub({
      id: "m",
      name: "Missing",
      status: "active",
      priceKnown: false,
      price: 99,
    }),
  ];
  assert.equal(confirmedMonthly(rows, asOf), 15);
  assert.equal(unverifiedMonthly(rows, asOf), 20);
});

test("an open promo without a charged price is not treated as the list price", () => {
  const row = sub({
    id: "promo",
    name: "Every",
    status: "active",
    price: 20,
    promo: { note: "Two months free", endsOn: "2026-12-31" },
  });
  assert.equal(confirmedMonthly([row], asOf), 0);
  const charged = {
    ...row,
    promo: { note: "Two months free", endsOn: "2026-12-31", chargedPrice: 0 },
  };
  assert.equal(confirmedMonthly([charged], asOf), 0);
  const over = {
    ...row,
    promo: { note: "Ended", endsOn: "2026-12-01" },
  };
  assert.equal(confirmedMonthly([over], asOf), 20);
});

test("upcoming charges use the next charge date and skip canceled, ended, and non-subscriptions", () => {
  const rows = [
    sub({ id: "soon", name: "Soon", status: "active", nextBilling: "2026-12-28", price: 12 }),
    sub({ id: "later", name: "Later", status: "active", nextBilling: "2027-02-01", price: 12 }),
    sub({
      id: "cancel",
      name: "Cancel",
      status: "canceled_with_access",
      nextBilling: "2026-12-20",
      endDate: "2026-12-30",
    }),
    sub({ id: "ended", name: "Ended", status: "ended", nextBilling: "2026-12-20" }),
    sub({
      id: "credit",
      name: "Credit",
      status: "not_subscription",
      nextBilling: "2026-12-20",
    }),
    sub({
      id: "pause",
      name: "Pause",
      status: "paused",
      nextBilling: "2026-12-22",
      price: 7,
    }),
    sub({
      id: "guess",
      name: "No date",
      status: "active",
      nextBilling: "",
    }),
  ];
  const upcoming = upcomingCharges(rows, 30, asOf);
  assert.deepEqual(
    upcoming.map((row) => row.sub.name),
    ["Pause", "Soon"],
  );
  assert.equal(upcoming.every((row) => row.confirmed), true);
});

test("backup round-trips assistant fields and rejects a full card number", () => {
  const workspace = createWorkspace();
  workspace.mode = "personal";
  workspace.subscriptions = [
    sub({
      id: "row",
      name: "Paper",
      status: "paused",
      source: "Agent",
      verification: "unverified",
      verificationNote: "No invoice yet",
      paymentLabel: "Amex Gold ••1003",
      resumeDate: "2027-01-04",
      needsCall: true,
      needsCallReason: "Keep or cancel?",
      externalId: "paper",
      sources: [
        {
          source: "HEY",
          observedOn: "2026-12-01",
          checkedAt: "2026-12-17T00:00:00.000Z",
          note: "Receipt",
        },
      ],
      cancelPath: "Billing → Cancel",
      cancelUrl: "https://app.paper.design/billing",
      proof: [
        {
          id: "p1",
          type: "email",
          label: "Receipt",
          date: "2026-12-01",
          excerpt: "Amount due $0",
        },
      ],
      promo: { note: "Free month", endsOn: "2026-12-31", chargedPrice: 0 },
      history: [
        { at: "2026-12-14T00:00:00.000Z", note: "Paused by MJ" },
      ],
    }),
  ];
  const backup = exportBackup(workspace);
  const restored = importBackup(backup);
  assert.equal(restored.subscriptions[0].paymentLabel, "Amex Gold ••1003");
  assert.equal(restored.subscriptions[0].needsCallReason, "Keep or cancel?");
  assert.equal(restored.subscriptions[0].sources?.[0].source, "HEY");
  const undated = sub({
    id: "undated",
    name: "No date",
    status: "active",
    nextBilling: "",
    source: "Agent",
    externalId: "no-date",
  });
  const undatedBackup = exportBackup({
    ...workspace,
    subscriptions: [undated],
  });
  assert.equal(importBackup(undatedBackup).subscriptions[0].nextBilling, "");
  assert.throws(
    () =>
      importBackup({
        ...backup,
        workspace: {
          ...backup.workspace,
          subscriptions: [
            {
              ...backup.workspace.subscriptions[0],
              paymentLabel: "4111111111111111",
            },
          ],
        },
      }),
    /full card number/,
  );
});
