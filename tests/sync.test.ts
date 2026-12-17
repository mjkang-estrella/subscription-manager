import assert from "node:assert/strict";
import test from "node:test";
import {
  authorizedRead,
  authorizedWrite,
  createMemoryBackend,
  eachProofItem,
  mintWorkspaceToken,
} from "../shared/syncApi.js";
import { assistantPatchSchema } from "../shared/fields.js";

const row = (externalId: string, name: string, extra: Record<string, unknown> = {}) => ({
  externalId,
  name,
  price: 12,
  cycle: "monthly",
  currency: "USD",
  status: "active",
  verification: "verified",
  nextBilling: "2026-12-20",
  ...extra,
});

async function setup() {
  const backend = createMemoryBackend();
  const tokenA = await mintWorkspaceToken(backend.tokens, "workspace-a");
  const tokenB = await mintWorkspaceToken(backend.tokens, "workspace-b");
  return { backend, tokenA, tokenB };
}

test("sync rejects a missing or foreign key and isolates workspaces", async () => {
  const { backend, tokenA, tokenB } = await setup();
  const denied = await authorizedRead(backend.tokens, backend.store, null);
  assert.equal(denied.status, 401);
  const bad = await authorizedRead(
    backend.tokens,
    backend.store,
    "Bearer not-a-key",
  );
  assert.equal(bad.status, 401);
  await authorizedWrite(
    backend.tokens,
    backend.store,
    `Bearer ${tokenA}`,
    { subscriptions: [row("notion", "Notion")] },
  );
  const other = await authorizedRead(
    backend.tokens,
    backend.store,
    `Bearer ${tokenB}`,
  );
  assert.equal(other.status, 200);
  assert.deepEqual(
    (other.body as { subscriptions: unknown[] }).subscriptions,
    [],
  );
  const own = await authorizedRead(
    backend.tokens,
    backend.store,
    `Bearer ${tokenA}`,
  );
  assert.equal(
    (own.body as { subscriptions: { name: string }[] }).subscriptions[0].name,
    "Notion",
  );
});

test("upsert is idempotent and a later send updates the same row", async () => {
  const { backend, tokenA } = await setup();
  const auth = `Bearer ${tokenA}`;
  const first = await authorizedWrite(backend.tokens, backend.store, auth, {
    subscriptions: [row("notion", "Notion", { price: 10 })],
  });
  const second = await authorizedWrite(backend.tokens, backend.store, auth, {
    subscriptions: [row("notion", "Notion", { price: 10 })],
  });
  const third = await authorizedWrite(backend.tokens, backend.store, auth, {
    subscriptions: [row("notion", "Notion Plus", { price: 16, plan: "Plus" })],
  });
  assert.equal((first.body as { results: { action: string }[] }).results[0].action, "created");
  assert.equal((second.body as { results: { action: string }[] }).results[0].action, "unchanged");
  assert.equal((third.body as { results: { action: string }[] }).results[0].action, "updated");
  const listed = await backend.store.list("workspace-a");
  assert.equal(listed.length, 1);
  assert.equal(listed[0].record.name, "Notion Plus");
  assert.equal(listed[0].record.price, 16);
  assert.equal(listed[0].createdAt, listed[0].record.createdAt);
});

test("invalid rows are reported and valid rows in the same request are saved", async () => {
  const { backend, tokenA } = await setup();
  const result = await authorizedWrite(
    backend.tokens,
    backend.store,
    `Bearer ${tokenA}`,
    {
      subscriptions: [
        row("ok", "Ok Service"),
        { externalId: "bad", name: "Bad", paymentLabel: "4111111111111111" },
        { name: "Missing key" },
      ],
    },
  );
  assert.equal(result.status, 200);
  const results = (result.body as { results: { externalId?: string; ok: boolean; error?: string }[] }).results;
  assert.equal(results[0].ok, true);
  assert.equal(results[1].ok, false);
  assert.match(results[1].error || "", /card number/);
  assert.equal(results[2].ok, false);
  assert.match(results[2].error || "", /externalId/);
  const listed = await backend.store.list("workspace-a");
  assert.deepEqual(listed.map((row) => row.externalId), ["ok"]);
});

test("a full sync marks absent rows removed and an explicit delete drops the row", async () => {
  const { backend, tokenA } = await setup();
  const auth = `Bearer ${tokenA}`;
  await authorizedWrite(backend.tokens, backend.store, auth, {
    subscriptions: [row("keep", "Keep"), row("drop", "Drop"), row("gone", "Gone")],
  });
  const full = await authorizedWrite(backend.tokens, backend.store, auth, {
    mode: "full",
    subscriptions: [row("keep", "Keep"), row("drop", "Drop")],
  });
  const removed = (full.body as { results: { externalId?: string; action?: string }[] }).results.find(
    (result) => result.externalId === "gone",
  );
  assert.equal(removed?.action, "removed");
  const after = await backend.store.list("workspace-a");
  assert.equal(after.find((row) => row.externalId === "gone")?.removedAt !== undefined, true);
  assert.equal(after.find((row) => row.externalId === "keep")?.removedAt, undefined);
  const deleted = await authorizedWrite(backend.tokens, backend.store, auth, {
    delete: ["drop", "missing"],
  });
  const actions = (deleted.body as { results: { externalId?: string; action?: string }[] }).results;
  assert.equal(actions.find((result) => result.externalId === "drop")?.action, "deleted");
  assert.equal(actions.find((result) => result.externalId === "missing")?.action, "absent");
  assert.equal(
    (await backend.store.list("workspace-a")).some((row) => row.externalId === "drop"),
    false,
  );
});

test("a malformed proof row does not abort the rest of the batch", () => {
  const seen: unknown[] = [];
  eachProofItem(
    {
      subscriptions: [
        null,
        { proof: "not-a-list" },
        { proof: [{ imageBase64: "abc" }] },
        { name: "Ok" },
      ],
    },
    (item) => seen.push(item.imageBase64),
  );
  assert.deepEqual(seen, ["abc"]);
});

test("blank access and resume dates are omitted instead of rejected", () => {
  const parsed = assistantPatchSchema.parse({
    resumeDate: "",
    endDate: "",
    status: "active",
  });
  assert.equal(parsed.resumeDate, undefined);
  assert.equal(parsed.endDate, undefined);
  assert.equal(parsed.status, "active");
});

test("a revoked key stops working and the raw key is not stored", async () => {
  const backend = createMemoryBackend();
  const token = await mintWorkspaceToken(backend.tokens, "workspace-a");
  await backend.tokens.revoke("workspace-a");
  const result = await authorizedRead(
    backend.tokens,
    backend.store,
    `Bearer ${token}`,
  );
  assert.equal(result.status, 401);
  const dumped = JSON.stringify({ ...backend });
  assert.equal(dumped.includes(token), false);
});
