import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  syncTokens: defineTable({
    workspaceId: v.string(),
    tokenHash: v.string(),
    createdAt: v.number(),
  })
    .index("by_hash", ["tokenHash"])
    .index("by_workspace", ["workspaceId"]),
  agentSubscriptions: defineTable({
    workspaceId: v.string(),
    externalId: v.string(),
    removedAt: v.optional(v.string()),
    createdAt: v.string(),
    updatedAt: v.string(),
    record: v.any(),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_workspace_external", ["workspaceId", "externalId"]),
  proofFiles: defineTable({
    workspaceId: v.string(),
    storageId: v.string(),
  }).index("by_storage", ["storageId"]),
});
