import { z } from "zod";
import {
  externalIdSchema,
  syncEnvelopeSchema,
  syncRowSchema,
  type SyncRow,
} from "./fields.js";

export type StoredSubscription = {
  externalId: string;
  removedAt?: string;
  createdAt: string;
  updatedAt: string;
  record: PublicSubscription;
};

export type PublicSubscription = {
  externalId: string;
  name: string;
  domain?: string;
  plan?: string;
  price?: number;
  currency?: SyncRow["currency"];
  cycle?: SyncRow["cycle"];
  nextBilling?: string;
  category?: SyncRow["category"];
  status: NonNullable<SyncRow["status"]>;
  endDate?: string;
  resumeDate?: string;
  verification: "verified" | "unverified";
  verificationNote?: string;
  paymentLabel?: string;
  sources?: SyncRow["sources"];
  cancelPath?: string;
  cancelUrl?: string;
  proof?: NonNullable<SyncRow["proof"]>;
  promo?: SyncRow["promo"];
  history?: SyncRow["history"];
  needsCall?: boolean;
  needsCallReason?: string;
  notes?: string;
  billingNote?: string;
  createdAt: string;
  updatedAt: string;
  removedAt?: string;
};

export interface SyncStore {
  list(workspaceId: string): Promise<StoredSubscription[]>;
  get(
    workspaceId: string,
    externalId: string,
  ): Promise<StoredSubscription | null>;
  put(workspaceId: string, row: StoredSubscription): Promise<void>;
  remove(workspaceId: string, externalId: string): Promise<boolean>;
}

export interface TokenStore {
  findWorkspace(tokenHash: string): Promise<string | null>;
  replace(workspaceId: string, tokenHash: string): Promise<void>;
  revoke(workspaceId: string): Promise<void>;
}

export type RowResult = {
  externalId?: string;
  ok: boolean;
  action?: "created" | "updated" | "unchanged" | "deleted" | "removed" | "absent";
  error?: string;
};

const AUTH_ERROR = "This sync key is invalid or has been revoked.";

export async function sha256Hex(value: string) {
  const buf = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return [...new Uint8Array(buf)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function newSyncToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function bearerToken(header: string | null) {
  if (!header) return null;
  const match = /^Bearer ([a-f0-9]{64})$/i.exec(header.trim());
  return match ? match[1].toLowerCase() : null;
}

export async function workspaceFromAuth(
  tokens: TokenStore,
  header: string | null,
) {
  const token = bearerToken(header);
  if (!token) return null;
  return tokens.findWorkspace(await sha256Hex(token));
}

export async function mintWorkspaceToken(
  tokens: TokenStore,
  workspaceId: string,
) {
  const token = newSyncToken();
  await tokens.replace(workspaceId, await sha256Hex(token));
  return token;
}

function issue(error: z.ZodError) {
  const first = error.issues[0];
  const path = first?.path?.length ? `${first.path.join(".")}: ` : "";
  return `${path}${first?.message || "This row is invalid."}`;
}

function externalIdOf(value: unknown) {
  if (!value || typeof value !== "object" || !("externalId" in value))
    return undefined;
  const parsed = externalIdSchema.safeParse(
    (value as { externalId?: unknown }).externalId,
  );
  return parsed.success ? parsed.data : undefined;
}

const IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

function decodeImage(input: string): { bytes: Uint8Array; type: string } | string {
  const trimmed = input.trim();
  const data = /^data:([^;]+);base64,(.*)$/s.exec(trimmed);
  const type = data?.[1] || "image/png";
  const body = (data ? data[2] : trimmed).replace(/\s/g, "");
  if (!IMAGE_TYPES.has(type))
    return "Screenshots must be PNG, JPEG, WEBP, or GIF.";
  if (body.length > 2_000_000 || body.length % 4 !== 0)
    return "Screenshot is too large or is not valid base64.";
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body))
    return "Screenshot is not valid base64.";
  const bin = atob(body);
  if (bin.length > 1_500_000) return "Screenshot is larger than 1.5 MB.";
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, type };
}

/** Stores screenshot bytes and replaces imageBase64 with a storage id before validation. */
export async function prepareRows(
  rows: unknown[],
  save?: (bytes: Uint8Array, contentType: string) => Promise<string>,
) {
  const protect = new Set<string>();
  const prepared = [];
  for (const row of rows) {
    if (!row || typeof row !== "object" || !Array.isArray((row as { proof?: unknown }).proof)) {
      prepared.push(row);
      continue;
    }
    const copy = structuredClone(row) as {
      proof?: Record<string, unknown>[];
    };
    let failed = false;
    for (const item of copy.proof ?? []) {
      if (typeof item.imageBase64 !== "string") continue;
      const id = externalIdOf(row);
      if (id) protect.add(id);
      if (!save) {
        failed = true;
        break;
      }
      const decoded = decodeImage(item.imageBase64);
      if (typeof decoded === "string") {
        failed = true;
        break;
      }
      try {
        item.storageId = await save(decoded.bytes, decoded.type);
        delete item.imageBase64;
        if (!item.id) item.id = crypto.randomUUID();
      } catch {
        failed = true;
        break;
      }
    }
    prepared.push(failed ? row : copy);
  }
  return { rows: prepared, protect };
}

function toPublic(
  row: SyncRow,
  times: { createdAt: string; updatedAt: string; removedAt?: string },
): PublicSubscription {
  const verification =
    row.verification ??
    (row.price === undefined || row.cycle === undefined
      ? "unverified"
      : "verified");
  const history = [...(row.history ?? [])];
  if (row.historyNote && !history.some((h) => h.note === row.historyNote))
    history.push({ at: times.updatedAt, note: row.historyNote });
  const proof = row.proof?.map((item) => {
    const { imageBase64: _drop, ...rest } = item;
    return { ...rest, id: rest.id || crypto.randomUUID() };
  });
  return {
    externalId: row.externalId,
    name: row.name,
    ...(row.domain ? { domain: row.domain } : {}),
    ...(row.plan ? { plan: row.plan } : {}),
    ...(row.price !== undefined ? { price: row.price } : {}),
    ...(row.currency ? { currency: row.currency } : {}),
    ...(row.cycle ? { cycle: row.cycle } : {}),
    ...(row.nextBilling ? { nextBilling: row.nextBilling } : {}),
    ...(row.category ? { category: row.category } : {}),
    status: row.status ?? "active",
    ...(row.endDate ? { endDate: row.endDate } : {}),
    ...(row.resumeDate ? { resumeDate: row.resumeDate } : {}),
    verification,
    ...(row.verificationNote ? { verificationNote: row.verificationNote } : {}),
    ...(row.paymentLabel ? { paymentLabel: row.paymentLabel } : {}),
    ...(row.sources?.length ? { sources: row.sources } : {}),
    ...(row.cancelPath ? { cancelPath: row.cancelPath } : {}),
    ...(row.cancelUrl ? { cancelUrl: row.cancelUrl } : {}),
    ...(proof?.length ? { proof } : {}),
    ...(row.promo ? { promo: row.promo } : {}),
    ...(history.length ? { history } : {}),
    ...(row.needsCall ? { needsCall: true } : {}),
    ...(row.needsCallReason ? { needsCallReason: row.needsCallReason } : {}),
    ...(row.notes ? { notes: row.notes } : {}),
    ...(row.billingNote ? { billingNote: row.billingNote } : {}),
    createdAt: times.createdAt,
    updatedAt: times.updatedAt,
    ...(times.removedAt ? { removedAt: times.removedAt } : {}),
  };
}

function sameRecord(a: PublicSubscription, b: PublicSubscription) {
  const strip = ({ updatedAt: _u, ...rest }: PublicSubscription) => rest;
  return JSON.stringify(strip(a)) === JSON.stringify(strip(b));
}

/** Walk proof items, skipping null rows and non-array proof so one bad row cannot abort the batch. */
export function eachProofItem(
  body: unknown,
  visit: (item: Record<string, unknown>) => void,
) {
  if (!body || typeof body !== "object" || !("subscriptions" in body)) return;
  const subscriptions = (body as { subscriptions?: unknown }).subscriptions;
  if (!Array.isArray(subscriptions)) return;
  for (const row of subscriptions) {
    if (!row || typeof row !== "object") continue;
    const proof = (row as { proof?: unknown }).proof;
    if (!Array.isArray(proof)) continue;
    for (const item of proof) {
      if (item && typeof item === "object") visit(item as Record<string, unknown>);
    }
  }
}

export async function readSubscriptions(store: SyncStore, workspaceId: string) {
  const rows = await store.list(workspaceId);
  return {
    subscriptions: rows
      .map((row) => row.record)
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export async function applySync(
  store: SyncStore,
  workspaceId: string,
  body: unknown,
  options?: {
    saveImage?: (bytes: Uint8Array, contentType: string) => Promise<string>;
    now?: string;
  },
): Promise<{ status: number; body: { error?: string; results?: RowResult[] } }> {
  const envelope = syncEnvelopeSchema.safeParse(body);
  if (!envelope.success)
    return { status: 400, body: { error: issue(envelope.error) } };
  const mode = envelope.data.mode ?? "upsert";
  const incoming = envelope.data.subscriptions ?? [];
  const prepared = await prepareRows(incoming, options?.saveImage);
  const now = options?.now ?? new Date().toISOString();
  const results: RowResult[] = [];
  const seen = new Set<string>();
  const present = new Set<string>(prepared.protect);
  for (const raw of prepared.rows) {
    const id = externalIdOf(raw);
    if (id) present.add(id);
    const parsed = syncRowSchema.safeParse(raw);
    if (!parsed.success) {
      results.push({
        ...(id ? { externalId: id } : {}),
        ok: false,
        error: issue(parsed.error),
      });
      continue;
    }
    const row = parsed.data;
    if (row.proof?.some((item) => item.imageBase64)) {
      results.push({
        externalId: row.externalId,
        ok: false,
        error:
          "The screenshot could not be stored. Send a base64 PNG, JPEG, WEBP, or GIF under 1.5 MB.",
      });
      continue;
    }
    if (seen.has(row.externalId)) {
      results.push({
        externalId: row.externalId,
        ok: false,
        error: "Duplicate externalId in this request.",
      });
      continue;
    }
    seen.add(row.externalId);
    if (row.removed) {
      const existing = await store.get(workspaceId, row.externalId);
      if (!existing) {
        results.push({
          externalId: row.externalId,
          ok: true,
          action: "absent",
        });
        continue;
      }
      if (!existing.removedAt) {
        existing.removedAt = now;
        existing.updatedAt = now;
        existing.record = {
          ...existing.record,
          removedAt: now,
          updatedAt: now,
        };
        await store.put(workspaceId, existing);
      }
      results.push({
        externalId: row.externalId,
        ok: true,
        action: "removed",
      });
      continue;
    }
    const existing = await store.get(workspaceId, row.externalId);
    const createdAt = existing?.createdAt ?? now;
    const next = toPublic(row, { createdAt, updatedAt: now });
    if (
      existing &&
      !existing.removedAt &&
      sameRecord(existing.record, next)
    ) {
      results.push({
        externalId: row.externalId,
        ok: true,
        action: "unchanged",
      });
      continue;
    }
    await store.put(workspaceId, {
      externalId: row.externalId,
      createdAt,
      updatedAt: now,
      record: next,
    });
    results.push({
      externalId: row.externalId,
      ok: true,
      action: existing ? "updated" : "created",
    });
  }
  for (const id of envelope.data.delete ?? []) {
    present.add(id);
    const existed = await store.remove(workspaceId, id);
    results.push({
      externalId: id,
      ok: true,
      action: existed ? "deleted" : "absent",
    });
  }
  if (mode === "full") {
    for (const row of await store.list(workspaceId)) {
      if (present.has(row.externalId) || row.removedAt) continue;
      row.removedAt = now;
      row.updatedAt = now;
      row.record = { ...row.record, removedAt: now, updatedAt: now };
      await store.put(workspaceId, row);
      results.push({
        externalId: row.externalId,
        ok: true,
        action: "removed",
      });
    }
  }
  return { status: 200, body: { results } };
}

export function createMemoryBackend() {
  const tokenByWorkspace = new Map<string, string>();
  const workspaceByHash = new Map<string, string>();
  const rows = new Map<string, StoredSubscription>();
  const files = new Map<string, { workspaceId: string; bytes: Uint8Array; type: string }>();
  const key = (workspaceId: string, externalId: string) =>
    `${workspaceId}\u0000${externalId}`;
  const tokens: TokenStore = {
    async findWorkspace(hash) {
      return workspaceByHash.get(hash) ?? null;
    },
    async replace(workspaceId, hash) {
      const previous = tokenByWorkspace.get(workspaceId);
      if (previous) workspaceByHash.delete(previous);
      tokenByWorkspace.set(workspaceId, hash);
      workspaceByHash.set(hash, workspaceId);
    },
    async revoke(workspaceId) {
      const previous = tokenByWorkspace.get(workspaceId);
      if (previous) workspaceByHash.delete(previous);
      tokenByWorkspace.delete(workspaceId);
    },
  };
  const store: SyncStore = {
    async list(workspaceId) {
      return [...rows.entries()]
        .filter(([k]) => k.startsWith(`${workspaceId}\u0000`))
        .map(([, row]) => structuredClone(row));
    },
    async get(workspaceId, externalId) {
      const row = rows.get(key(workspaceId, externalId));
      return row ? structuredClone(row) : null;
    },
    async put(workspaceId, row) {
      rows.set(key(workspaceId, row.externalId), structuredClone(row));
    },
    async remove(workspaceId, externalId) {
      return rows.delete(key(workspaceId, externalId));
    },
  };
  return {
    tokens,
    store,
    async saveImage(workspaceId: string, bytes: Uint8Array, type: string) {
      const id = crypto.randomUUID();
      files.set(id, { workspaceId, bytes, type });
      return id;
    },
    file(id: string) {
      return files.get(id) ?? null;
    },
  };
}

export async function authorizedRead(
  tokens: TokenStore,
  store: SyncStore,
  header: string | null,
) {
  const workspaceId = await workspaceFromAuth(tokens, header);
  if (!workspaceId)
    return { status: 401, body: { error: AUTH_ERROR } };
  return { status: 200, body: await readSubscriptions(store, workspaceId) };
}

export async function authorizedWrite(
  tokens: TokenStore,
  store: SyncStore,
  header: string | null,
  body: unknown,
  saveImage?: (workspaceId: string, bytes: Uint8Array, type: string) => Promise<string>,
) {
  const workspaceId = await workspaceFromAuth(tokens, header);
  if (!workspaceId)
    return { status: 401, body: { error: AUTH_ERROR } };
  return applySync(store, workspaceId, body, {
    saveImage: saveImage
      ? (bytes, type) => saveImage(workspaceId, bytes, type)
      : undefined,
  });
}
