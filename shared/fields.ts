import { z } from "zod";
import {
  CATEGORIES,
  RECORD_SOURCES,
  SUBSCRIPTION_STATUSES,
} from "./types.js";
import { paymentLabelError } from "./ledger.js";

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));
export const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (v) =>
      Number.isFinite(Date.parse(`${v}T00:00:00Z`)) &&
      new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v,
    "Use a real calendar date (YYYY-MM-DD).",
  );
const optionalDate = z
  .union([calendarDate, z.literal("")])
  .optional()
  .transform((v) => (v ? v : undefined));
const timestamp = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/)
  .refine((v) => Number.isFinite(Date.parse(v)), "Use an ISO timestamp.");
export const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => {
    try {
      return ["https:", "http:"].includes(new URL(v).protocol);
    } catch {
      return false;
    }
  }, "Use an http or https URL.");
const amount = z.number().finite().min(0).max(100000000);
const cycle = z.enum(["monthly", "yearly"]);
const currency = z.enum([
  "USD",
  "KRW",
  "EUR",
  "GBP",
  "JPY",
  "CAD",
  "AUD",
  "TRY",
]);

export const externalIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9._:-]*$/,
    "externalId may contain letters, numbers, and . _ : -",
  );

export const paymentLabelSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .superRefine((v, ctx) => {
    const error = paymentLabelError(v);
    if (error)
      ctx.addIssue({ code: "custom", message: error, path: [] });
  });

export const sourceSchema = z.object({
  source: z.enum(RECORD_SOURCES),
  observedOn: calendarDate.optional(),
  checkedAt: timestamp.optional(),
  note: optionalText(300),
});

export const proofSchema = z
  .object({
    id: z.string().trim().min(1).max(80).optional(),
    type: z.enum(["screenshot", "email", "confirmation_page"]),
    label: text(160),
    date: calendarDate.optional(),
    url: httpUrl.optional(),
    excerpt: optionalText(4000),
    storageId: z.string().trim().min(1).max(200).optional(),
    imageBase64: z.string().max(2_000_000).optional(),
  })
  .superRefine((p, ctx) => {
    if (!p.url && !p.excerpt && !p.storageId && !p.imageBase64)
      ctx.addIssue({
        code: "custom",
        message: "Add a URL, a text excerpt, or a screenshot.",
      });
  });

export const promoSchema = z.object({
  note: text(500),
  endsOn: calendarDate.optional(),
  chargedPrice: amount.optional(),
});

export const historySchema = z.object({
  at: timestamp,
  note: text(500),
});

const status = z.enum(SUBSCRIPTION_STATUSES);

/** Fields the Personal form and the agent may both set. All optional. */
export const assistantPatchSchema = z.object({
  status: status.optional(),
  resumeDate: optionalDate,
  endDate: optionalDate,
  verification: z.enum(["verified", "unverified"]).optional(),
  verificationNote: optionalText(500),
  paymentLabel: z.union([paymentLabelSchema, z.literal("")]).optional(),
  sources: z.array(sourceSchema).max(30).optional(),
  cancelPath: optionalText(500),
  cancelUrl: z.union([httpUrl, z.literal("")]).optional(),
  proof: z.array(proofSchema).max(40).optional(),
  promo: z.union([promoSchema, z.null()]).optional(),
  history: z.array(historySchema).max(200).optional(),
  historyNote: z.union([text(500), z.literal("")]).optional(),
  needsCall: z.boolean().optional(),
  needsCallReason: optionalText(300),
  externalId: externalIdSchema.optional(),
  priceUnknown: z.boolean().optional(),
  cycleKnown: z.boolean().optional(),
  billingNote: optionalText(200),
});

export const syncRowSchema = z.object({
  externalId: externalIdSchema,
  name: text(100),
  domain: optionalText(160),
  plan: optionalText(100),
  price: amount.optional(),
  currency: currency.optional(),
  cycle: cycle.optional(),
  nextBilling: calendarDate.optional(),
  category: z.enum(CATEGORIES).optional(),
  status: status.optional(),
  endDate: calendarDate.optional(),
  resumeDate: calendarDate.optional(),
  verification: z.enum(["verified", "unverified"]).optional(),
  verificationNote: optionalText(500),
  paymentLabel: paymentLabelSchema.optional(),
  sources: z.array(sourceSchema).max(30).optional(),
  cancelPath: optionalText(500),
  cancelUrl: httpUrl.optional(),
  proof: z.array(proofSchema).max(40).optional(),
  promo: promoSchema.optional(),
  history: z.array(historySchema).max(200).optional(),
  historyNote: z.union([text(500), z.literal("")]).optional(),
  needsCall: z.boolean().optional(),
  needsCallReason: optionalText(300),
  notes: optionalText(3000),
  billingNote: optionalText(200),
  removed: z.boolean().optional(),
});

export const syncEnvelopeSchema = z
  .object({
    mode: z.enum(["upsert", "full"]).optional(),
    subscriptions: z.array(z.unknown()).max(500).optional(),
    delete: z.array(externalIdSchema).max(500).optional(),
  })
  .refine(
    (b) => b.subscriptions !== undefined || b.delete !== undefined,
    "Send subscriptions, delete, or both.",
  );

export type SyncRow = z.infer<typeof syncRowSchema>;
export type AssistantPatch = z.infer<typeof assistantPatchSchema>;
