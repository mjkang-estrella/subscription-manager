export const CATEGORIES = [
  "Productivity",
  "Entertainment",
  "Design",
  "Developer tools",
  "Lifestyle",
  "Storage",
  "Unspecified",
] as const;
export type Category = (typeof CATEGORIES)[number];
export const SUBSCRIPTION_STATUSES = [
  "active",
  "trial",
  "paused",
  "cancel_pending",
  "canceled_with_access",
  "cancelled",
  "ended",
  "expired",
  "not_subscription",
  "unconfirmed",
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];
export const SUBSCRIPTION_SOURCES = [
  "Demo",
  "Manual",
  "CSV",
  "Email",
  "Agent",
] as const;
export type SubscriptionOrigin = (typeof SUBSCRIPTION_SOURCES)[number];
export const RECORD_SOURCES = [
  "Gmail personal",
  "Gmail Berkeley",
  "HEY",
  "Amex statement",
  "X Money",
  "Bank",
  "Merchant account",
] as const;
export type RecordSource = (typeof RECORD_SOURCES)[number];
export type Verification = "verified" | "unverified";
export type FoundSource = {
  source: RecordSource;
  /** Calendar date the source refers to, when one was stated. */
  observedOn?: string;
  /** When this source was last checked. */
  checkedAt?: string;
  note?: string;
};
export type ProofItem = {
  id: string;
  type: "screenshot" | "email" | "confirmation_page";
  label: string;
  date?: string;
  url?: string;
  excerpt?: string;
  /** Private file in Convex storage. Never a full card image's raw bytes in the workspace JSON. */
  storageId?: string;
};
export type Promo = {
  note: string;
  endsOn?: string;
  /** Amount actually charged each cycle while the promo applies. Omitted when that amount was not observed. */
  chargedPrice?: number;
};
export type HistoryEntry = { at: string; note: string };
export type UsageMetric = "days" | "uses" | "quota" | "other";
export type Evidence = {
  id: string;
  source:
    | "Account activity"
    | "Browser activity"
    | "Self-reported"
    | "Receipt"
    | "Check-in";
  summary: string;
  sourceUrl?: string;
  observedAt: string;
  confidence: "High" | "Medium" | "Low";
  metric?: UsageMetric;
  unit?: string;
  createdAt?: string;
  wouldRenew?: boolean;
  value?: "personal" | "shared" | "background";
  days?: number;
  usage?: number;
  limit?: number;
};
export type Subscription = {
  id: string;
  name: string;
  domain: string;
  plan: string;
  price: number;
  currency: "USD" | "KRW" | "EUR" | "GBP" | "JPY" | "CAD" | "AUD" | "TRY";
  cycle: "monthly" | "yearly";
  nextBilling: string;
  category: Category;
  color: string;
  icon: string;
  status: SubscriptionStatus;
  endDate?: string;
  /** When paused, the date billing is expected to resume. Not a charge date. */
  resumeDate?: string;
  priceKnown?: boolean;
  /** False when the agent did not observe a billing cycle. The stored cycle is then only a placeholder. */
  cycleKnown?: boolean;
  billingNote?: string;
  verification?: Verification;
  /** What is still missing before this row can be treated as confirmed. */
  verificationNote?: string;
  /** Display label only, such as "Amex Gold ••1003". Never a full card number. */
  paymentLabel?: string;
  sources?: FoundSource[];
  cancelPath?: string;
  cancelUrl?: string;
  proof?: ProofItem[];
  promo?: Promo;
  history?: HistoryEntry[];
  needsCall?: boolean;
  needsCallReason?: string;
  /** Stable key from the agent sync. Re-sending the same key updates this row. */
  externalId?: string;
  /** Set when a full sync no longer included this key. */
  removedAt?: string;
  /** When the agent last wrote this row. */
  agentUpdatedAt?: string;
  hasDataToMove?: boolean;
  /** False for a service billed for something physical: a car, device cover, a gym, home internet. */
  digital?: boolean;
  charges?: Charge[];
  research?: Research;
  offers?: PlanOffer[];
  alerts?: string[];
  scheduledChange?: {
    plan: string;
    price: number;
    cycle: "monthly" | "yearly";
    effectiveDate: string;
    nextBilling: string;
  };
  source: SubscriptionOrigin;
  evidence: Evidence[];
  notes: string;
  createdAt: string;
};
export type Recommendation = {
  id: string;
  subscriptionId: string;
  title: string;
  detail: string;
  savings: number;
  kind: "cancel" | "downgrade" | "yearly" | "migrate";
  confidence: "High" | "Medium";
  caveat: string;
  evidenceId?: string;
  offerId?: string;
  illustrative?: boolean;
};
export type ActionKind = Recommendation["kind"];
export type Action = {
  id: string;
  subscriptionId: string;
  subscriptionName: string;
  kind: ActionKind;
  status:
    | "awaiting_approval"
    | "running"
    | "completed"
    | "failed"
    | "discarded"
    | "expired"
    | "superseded"
    | "historical";
  expiresAt?: string;
  fingerprint?: string;
  offerId?: string;
  appliedAt?: string;
  fixtureVariant?: "standard" | "alternate";
  merchantRunId?: string;
  artifactAvailable?: boolean;
  fromPlan: string;
  toPlan: string;
  fromPrice: number;
  toPrice: number;
  fromCycle: "monthly" | "yearly";
  toCycle: "monthly" | "yearly";
  effectiveDate: string;
  consequence: string;
  steps: { label: string; status: "pending" | "done" | "running" | "failed" }[];
  createdAt: string;
  approvedAt?: string;
  completedAt?: string;
  error?: string;
  confirmation?: string;
  liveViewUrl?: string;
  browserId?: string;
  verification?: {
    plan: string;
    price: number;
    cycle: string;
    status: string;
    effectiveDate?: string;
    scheduled?: boolean;
    exportedItems?: number;
    importedItems?: number;
  };
  mode: "sandbox";
};
export type Workspace = {
  schemaVersion?: number;
  lastVisitedAt?: string;
  keptRenewals?: Record<string, string>;
  outcomes?: RecordedOutcome[];
  dismissedOpportunityIds?: string[];
  subscriptions: Subscription[];
  actions: Action[];
  mode: "demo" | "personal";
  createdAt: string;
};
export type Integration = {
  id: string;
  name: string;
  description: string;
  configured: boolean;
  status: string;
};

export type Charge = {
  id: string;
  date: string;
  amount: number;
  currency: "USD" | "KRW" | "EUR" | "GBP" | "JPY" | "CAD" | "AUD" | "TRY";
  source: "CSV" | "Email" | "Manual";
  description?: string;
  sourceUrl?: string;
};
export type PlanOffer = {
  id: string;
  kind: "downgrade" | "yearly" | "migrate";
  plan: string;
  price: number;
  cycle: "monthly" | "yearly";
  sourceUrl?: string;
  quote?: string;
  checkedAt: string;
  confirmedAt?: string;
  provenance: "research" | "user" | "demo";
  capabilityLoss: string;
  migrationEffort?: string;
};
export type Research = {
  summary: string;
  sources: { title: string; url: string }[];
  checkedAt: string;
  plans?: PlanOffer[];
};
export type Terms = {
  plan: string;
  price: number;
  cycle: "monthly" | "yearly";
  status: Subscription["status"];
  nextBilling: string;
  endDate?: string;
};
export type RecordedOutcome = {
  id: string;
  subscriptionId: string;
  subscriptionName: string;
  source: "manual" | "demo";
  kind: "cancel" | "plan";
  before: Terms;
  after: Terms;
  effectiveDate: string;
  recordedAt: string;
  monthlyReduction: number;
  note?: string;
};
export type Verdict = {
  kind:
    "keep" | "needs_evidence" | "cancel" | "downgrade" | "yearly" | "migrate";
  label: string;
  detail: string;
  evidence?: Evidence;
  recommendation?: Recommendation;
  costPerUse?: number;
  unit?: string;
};
