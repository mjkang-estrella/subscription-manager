import { v } from "convex/values";
import {
  internalMutationGeneric,
  internalQueryGeneric,
} from "convex/server";
import {
  applySync,
  readSubscriptions,
  type StoredSubscription,
  type SyncStore,
  type TokenStore,
} from "../shared/syncApi.js";

type TokenDoc = {
  _id: string;
  workspaceId: string;
  tokenHash: string;
};
type RowDoc = {
  _id: string;
  workspaceId: string;
  externalId: string;
  removedAt?: string;
  createdAt: string;
  updatedAt: string;
  record: StoredSubscription["record"];
};

type Range = { eq: (field: string, value: string) => Range };

// Convex registers these with the generated data model. The adapter below
// talks to the tables in schema.ts; the generic builders keep this file
// typechecking before `npx convex dev` generates DataModel.
type Db = {
  query(table: "syncTokens" | "agentSubscriptions" | "proofFiles"): {
    withIndex(
      name: string,
      build: (q: Range) => Range,
    ): {
      collect(): Promise<Array<TokenDoc & RowDoc>>;
      unique(): Promise<(TokenDoc & RowDoc) | null>;
    };
  };
  insert(
    table: "syncTokens" | "agentSubscriptions" | "proofFiles",
    doc: Record<string, unknown>,
  ): Promise<string>;
  patch(id: string, doc: Record<string, unknown>): Promise<void>;
  delete(id: string): Promise<void>;
};

function stores(db: Db): { tokens: TokenStore; subscriptions: SyncStore } {
  const tokens: TokenStore = {
    async findWorkspace(tokenHash) {
      const doc = await db
        .query("syncTokens")
        .withIndex("by_hash", (q) => q.eq("tokenHash", tokenHash))
        .unique();
      return doc?.workspaceId ?? null;
    },
    async replace(workspaceId, tokenHash) {
      const existing = await db
        .query("syncTokens")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .collect();
      for (const doc of existing) await db.delete(doc._id);
      await db.insert("syncTokens", {
        workspaceId,
        tokenHash,
        createdAt: Date.now(),
      });
    },
    async revoke(workspaceId) {
      const existing = await db
        .query("syncTokens")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .collect();
      for (const doc of existing) await db.delete(doc._id);
    },
  };
  const toStored = (doc: RowDoc): StoredSubscription => ({
    externalId: doc.externalId,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    ...(doc.removedAt ? { removedAt: doc.removedAt } : {}),
    record: doc.record,
  });
  const subscriptions: SyncStore = {
    async list(workspaceId) {
      const docs = await db
        .query("agentSubscriptions")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .collect();
      return docs.map((doc) => toStored(doc));
    },
    async get(workspaceId, externalId) {
      const doc = await db
        .query("agentSubscriptions")
        .withIndex("by_workspace_external", (q) =>
          q.eq("workspaceId", workspaceId).eq("externalId", externalId),
        )
        .unique();
      return doc ? toStored(doc) : null;
    },
    async put(workspaceId, row) {
      const doc = await db
        .query("agentSubscriptions")
        .withIndex("by_workspace_external", (q) =>
          q.eq("workspaceId", workspaceId).eq("externalId", row.externalId),
        )
        .unique();
      const value = {
        workspaceId,
        externalId: row.externalId,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        record: row.record,
        ...(row.removedAt ? { removedAt: row.removedAt } : { removedAt: undefined }),
      };
      if (doc) await db.delete(doc._id);
      const { removedAt: _omit, ...rest } = value;
      await db.insert("agentSubscriptions", {
        ...rest,
        ...(row.removedAt ? { removedAt: row.removedAt } : {}),
      });
    },
    async remove(workspaceId, externalId) {
      const doc = await db
        .query("agentSubscriptions")
        .withIndex("by_workspace_external", (q) =>
          q.eq("workspaceId", workspaceId).eq("externalId", externalId),
        )
        .unique();
      if (!doc) return false;
      await db.delete(doc._id);
      return true;
    },
  };
  return { tokens, subscriptions };
}

export const workspaceForHash = internalQueryGeneric({
  args: { tokenHash: v.string() },
  handler: async (ctx, args) => {
    const { tokens } = stores(ctx.db as unknown as Db);
    return await tokens.findWorkspace(args.tokenHash);
  },
});

export const readForWorkspace = internalQueryGeneric({
  args: { workspaceId: v.string() },
  handler: async (ctx, args) => {
    const { subscriptions } = stores(ctx.db as unknown as Db);
    return await readSubscriptions(subscriptions, args.workspaceId);
  },
});

export const applyForWorkspace = internalMutationGeneric({
  args: { workspaceId: v.string(), body: v.any() },
  handler: async (ctx, args) => {
    const { subscriptions } = stores(ctx.db as unknown as Db);
    return await applySync(subscriptions, args.workspaceId, args.body);
  },
});

export const storeTokenHash = internalMutationGeneric({
  args: { workspaceId: v.string(), tokenHash: v.string() },
  handler: async (ctx, args) => {
    const { tokens } = stores(ctx.db as unknown as Db);
    await tokens.replace(args.workspaceId, args.tokenHash);
    return { ok: true as const };
  },
});

export const revokeForWorkspace = internalMutationGeneric({
  args: { workspaceId: v.string() },
  handler: async (ctx, args) => {
    const { tokens } = stores(ctx.db as unknown as Db);
    await tokens.revoke(args.workspaceId);
    return { ok: true };
  },
});

export const rememberProof = internalMutationGeneric({
  args: { workspaceId: v.string(), storageId: v.string() },
  handler: async (ctx, args) => {
    await (ctx.db as unknown as Db).insert("proofFiles", args);
    return { ok: true };
  },
});

export const proofWorkspace = internalQueryGeneric({
  args: { storageId: v.string() },
  handler: async (ctx, args) => {
    const doc = await (ctx.db as unknown as Db)
      .query("proofFiles")
      .withIndex("by_storage", (q) => q.eq("storageId", args.storageId))
      .unique();
    return doc?.workspaceId ?? null;
  },
});
