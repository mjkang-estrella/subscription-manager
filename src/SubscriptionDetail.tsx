import { useState } from "react";
import { CircleAlert, FileText, Sparkles, X } from "lucide-react";
import type { Action, Subscription, Workspace } from "../shared/types";
import {
  decidingEvidence,
  evidenceIsFresh,
  money,
  nextRenewal,
  verdict,
} from "../shared/domain";
import {
  chargeAmount,
  isVerified,
  monthlyCharge,
  statusText,
} from "../shared/ledger";
import { del } from "./api";
import { Logo, UsageBadge, useDrawerFocus } from "./components";
import { dateLabel, errorText, per } from "./format";
import { UsagePanel, evidenceMeasure } from "./UsagePanel";
import { AlternativesPanel } from "./AlternativesPanel";
import { ChangePanel } from "./ChangePanel";

export type DetailTab = "overview" | "usage" | "alternatives" | "change";
const TABS: { id: DetailTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "usage", label: "Usage" },
  { id: "alternatives", label: "Plans" },
  { id: "change", label: "Change" },
];

export function SubscriptionDetail({
  sub,
  workspace,
  initialTab = "overview",
  dismissing,
  onDismiss,
  onClose,
  onEdit,
  onRefresh,
  onWorkspace,
  onAction,
  onNotify,
}: {
  sub: Subscription;
  workspace: Workspace;
  initialTab?: DetailTab;
  dismissing: boolean;
  onDismiss: (id: string, dismissed: boolean) => Promise<void>;
  onClose: () => void;
  onEdit: () => void;
  onRefresh: () => Promise<void>;
  onWorkspace: (ws: Workspace) => void;
  onAction: (a: Action) => void;
  onNotify: (s: string) => void;
}) {
  const focusRef = useDrawerFocus();
  const [tab, setTab] = useState<DetailTab>(initialTab);
  const demo = workspace.mode === "demo";
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        ref={focusRef}
        tabIndex={-1}
        className="detail-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`${sub.name} details`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="detail-toolbar">
          <span>Subscription details</span>
          <button
            className="icon-button"
            aria-label="Close subscription details"
            onClick={onClose}
          >
            <X size={21} />
          </button>
        </div>
        <div className="detail-hero">
          <Logo sub={sub} />
          <div>
            <h2>{sub.name}</h2>
            <p>
              {sub.plan}{" "}
              <span>
                · {sub.source === "Demo" ? "Demo subscription" : sub.source}
              </span>
            </p>
          </div>
          <button className="button secondary compact" onClick={onEdit}>
            Edit
          </button>
        </div>
        <div
          className="detail-tabs"
          role="tablist"
          aria-label="Subscription sections"
        >
          {TABS.map((t) => (
            <button
              role="tab"
              aria-selected={tab === t.id}
              className={tab === t.id ? "active" : ""}
              onClick={() => setTab(t.id)}
              key={t.id}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="detail-content" role="tabpanel">
          {tab === "overview" && (
            <Overview
              sub={sub}
              workspace={workspace}
              dismissing={dismissing}
              onDismiss={onDismiss}
              onTab={setTab}
              onRefresh={onRefresh}
              onClose={onClose}
              onNotify={onNotify}
            />
          )}
          {tab === "usage" && (
            <UsagePanel
              sub={sub}
              demo={demo}
              onRefresh={onRefresh}
              onNotify={onNotify}
            />
          )}
          {tab === "alternatives" && (
            <AlternativesPanel
              sub={sub}
              onRefresh={onRefresh}
              onNotify={onNotify}
            />
          )}
          {tab === "change" && (
            <ChangePanel
              sub={sub}
              workspace={workspace}
              onWorkspace={(ws) => {
                onWorkspace(ws);
                onNotify("Change recorded.");
              }}
              onAction={onAction}
              onEdit={onEdit}
            />
          )}
        </div>
      </aside>
    </div>
  );
}

function Overview({
  sub,
  workspace,
  dismissing,
  onDismiss,
  onTab,
  onRefresh,
  onClose,
  onNotify,
}: {
  sub: Subscription;
  workspace: Workspace;
  dismissing: boolean;
  onDismiss: (id: string, dismissed: boolean) => Promise<void>;
  onTab: (t: DetailTab) => void;
  onRefresh: () => Promise<void>;
  onClose: () => void;
  onNotify: (s: string) => void;
}) {
  const v = verdict(sub);
  const deciding = decidingEvidence(sub);
  const renewal = nextRenewal(sub);
  const rec = v.recommendation;
  const dismissed = Boolean(
    rec && workspace.dismissedOpportunityIds?.includes(rec.id),
  );
  const [allCharges, setAllCharges] = useState(false);
  const [removeConfirm, setRemoveConfirm] = useState(false),
    [working, setWorking] = useState(false),
    [error, setError] = useState("");
  const charges = [...(sub.charges ?? [])].sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  return (
    <>
      {(sub.status === "unconfirmed" || !isVerified(sub)) && (
        <div className="notice">
          {sub.verificationNote ||
            "This row is unverified, so it is left out of confirmed totals."}
        </div>
      )}
      {sub.needsCall && (
        <div className="notice needs-call-inline" role="status">
          Needs your call. {sub.needsCallReason || "A decision is waiting."}
        </div>
      )}
      {sub.billingNote && <p className="small-note">{sub.billingNote}</p>}
      <div className="detail-price">
        <strong>
          {chargeAmount(sub) === null
            ? "Unknown price"
            : money(chargeAmount(sub)!, sub.currency)}
        </strong>
        <span>
          {!isVerified(sub) || sub.cycleKnown === false
            ? "not in confirmed totals"
            : `per ${per(sub.cycle)}`}
        </span>
        <UsageBadge sub={sub} />
      </div>
      <div className="detail-facts">
        <div>
          <span>Status</span>
          <strong>{statusText(sub)}</strong>
        </div>
        <div>
          <span>
            {sub.status === "cancel_pending" ||
            sub.status === "canceled_with_access"
              ? "Access ends"
              : "Next renewal"}
          </span>
          <strong>
            {sub.status === "cancel_pending" && sub.endDate
              ? dateLabel(sub.endDate, true)
              : renewal
                ? dateLabel(renewal, true)
                : "None projected"}
          </strong>
        </div>
        <div>
          <span>
            {sub.status === "unconfirmed" ? "Forecast" : "Monthly equivalent"}
          </span>
          <strong>
            {monthlyCharge(sub) === null
              ? "Not confirmed"
              : money(monthlyCharge(sub)!, sub.currency)}
          </strong>
        </div>
        <div>
          <span>Category</span>
          <strong>{sub.category}</strong>
        </div>
        <div>
          <span>Website</span>
          <strong>{sub.domain || "Not provided"}</strong>
        </div>
        {sub.paymentLabel && (
          <div>
            <span>Card</span>
            <strong>{sub.paymentLabel}</strong>
          </div>
        )}
        {sub.resumeDate && (
          <div>
            <span>Resume date</span>
            <strong>{dateLabel(sub.resumeDate, true)}</strong>
          </div>
        )}
      </div>
      <AgentFacts sub={sub} />
      {sub.scheduledChange && (
        <p className="notice" role="status">
          Changes to {sub.scheduledChange.plan} at{" "}
          {money(sub.scheduledChange.price, sub.currency)}/
          {per(sub.scheduledChange.cycle)} on{" "}
          {dateLabel(sub.scheduledChange.effectiveDate, true)}.
        </p>
      )}
      {(sub.alerts ?? []).length > 0 && (
        <ul className="notice warning alert-list" aria-label="Alerts">
          {sub.alerts!.map((a) => (
            <li key={a}>
              <CircleAlert size={15} />
              {a}
            </li>
          ))}
        </ul>
      )}

      <section className={`verdict verdict-${v.kind}`} aria-label="Verdict">
        <div className="verdict-head">
          <Sparkles size={19} />
          <h3>{v.label}</h3>
        </div>
        <p>{v.detail}</p>
        {deciding ? (
          <p className="verdict-source">
            <FileText size={14} />
            Based on {deciding.source.toLowerCase()} from{" "}
            {dateLabel(deciding.observedAt, true)} · {deciding.confidence}{" "}
            confidence
            {evidenceMeasure(deciding) ? ` · ${evidenceMeasure(deciding)}` : ""}
            {!evidenceIsFresh(deciding) ? " · stale" : ""}
          </p>
        ) : null}
        {v.costPerUse !== undefined && (
          <p className="verdict-source">
            About {money(v.costPerUse, sub.currency)} per {v.unit ?? "use"}
          </p>
        )}
        {rec && !dismissed && (
          <>
            <strong className="verdict-saving">
              {rec.savings > 0
                ? `${money(rec.savings, sub.currency)} / month ${rec.illustrative ? "demo estimate" : "potential"}`
                : rec.kind === "cancel"
                  ? ""
                  : "Price unconfirmed"}
            </strong>
            <small>{rec.caveat}</small>
            <div className="inline-actions">
              <button
                className="button primary compact"
                onClick={() => onTab("change")}
              >
                Review change
              </button>
              {rec.savings === 0 && rec.kind !== "cancel" && (
                <button
                  className="button secondary compact"
                  onClick={() => onTab("alternatives")}
                >
                  Confirm a price
                </button>
              )}
              <button
                className="text-button"
                disabled={dismissing}
                onClick={() => void onDismiss(rec.id, true)}
              >
                {dismissing ? "Dismissing…" : "Dismiss"}
              </button>
            </div>
          </>
        )}
        {rec && dismissed && (
          <div className="dismissed-opportunity" role="status">
            <span>Suggestion dismissed.</span>
            <button
              className="text-button"
              disabled={dismissing}
              onClick={() => void onDismiss(rec.id, false)}
            >
              {dismissing ? "Restoring…" : "Restore"}
            </button>
          </div>
        )}
        {v.kind === "needs_evidence" && (
          <button
            className="button secondary compact"
            onClick={() => onTab("usage")}
          >
            Add evidence or check in
          </button>
        )}
      </section>

      {charges.length > 0 && (
        <section className="charge-history">
          <h3 className="detail-subheading">Charge history</h3>
          <ul>
            {charges.slice(0, allCharges ? undefined : 12).map((c) => (
              <li key={c.id} className={c.amount < 0 ? "refund" : ""}>
                <span>{dateLabel(c.date, true)}</span>
                <span className="charge-desc">
                  {c.sourceUrl ? (
                    <a href={c.sourceUrl} target="_blank" rel="noreferrer">
                      View receipt
                    </a>
                  ) : (
                    c.source
                  )}
                </span>
                <strong>
                  {c.amount < 0 ? "Refund " : ""}
                  {money(Math.abs(c.amount), c.currency)}
                </strong>
              </li>
            ))}
          </ul>
          {charges.length > 12 && (
            <button
              className="text-button"
              onClick={() => setAllCharges(!allCharges)}
            >
              {allCharges
                ? "Show recent charges"
                : `Show all ${charges.length} charges`}
            </button>
          )}
          <small className="muted">
            Imported or recorded charges. Projected renewals are not added here.
          </small>
        </section>
      )}

      {sub.evidence.filter((e) => e.sourceUrl).length > 0 && (
        <section className="charge-history">
          <h3 className="detail-subheading">Billing evidence</h3>
          {sub.evidence
            .filter((e) => e.sourceUrl)
            .map((e) => (
              <p key={e.id} className="small-note">
                {e.summary}{" "}
                <a href={e.sourceUrl} target="_blank" rel="noreferrer">
                  View source
                </a>
              </p>
            ))}
        </section>
      )}
      {sub.notes && <p className="small-note">{sub.notes}</p>}
      <div className="remove-subscription">
        {removeConfirm ? (
          <div className="notice">
            <span>
              Remove this record from Folio? This doesn’t cancel the
              subscription.
            </span>
            <button
              className="text-button danger"
              disabled={working}
              onClick={async () => {
                setWorking(true);
                setError("");
                try {
                  await del(`/api/subscriptions/${sub.id}`);
                  await onRefresh();
                  onClose();
                  onNotify("Subscription removed from Folio.");
                } catch (e) {
                  setError(errorText(e));
                } finally {
                  setWorking(false);
                }
              }}
            >
              Remove
            </button>
            <button
              className="text-button"
              onClick={() => setRemoveConfirm(false)}
            >
              Keep
            </button>
          </div>
        ) : (
          <button
            className="text-button"
            onClick={() => setRemoveConfirm(true)}
          >
            Remove from Folio
          </button>
        )}
      </div>
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
    </>
  );
}

function AgentFacts({ sub }: { sub: Subscription }) {
  const has =
    sub.sources?.length ||
    sub.cancelPath ||
    sub.cancelUrl ||
    sub.promo ||
    sub.proof?.length ||
    sub.history?.length;
  if (!has) return null;
  return (
    <div className="agent-facts">
      {sub.promo && (
        <section>
          <h3>Promo</h3>
          <p>
            {sub.promo.note}
            {sub.promo.endsOn
              ? `. Ends ${dateLabel(sub.promo.endsOn, true)}.`
              : "."}
            {sub.promo.chargedPrice !== undefined
              ? ` Charged ${money(sub.promo.chargedPrice, sub.currency)} while it applies.`
              : " The amount charged during this promo was not recorded, so it is left out of confirmed totals."}
          </p>
        </section>
      )}
      {(sub.cancelPath || sub.cancelUrl) && (
        <section>
          <h3>How to cancel</h3>
          {sub.cancelPath && <p>{sub.cancelPath}</p>}
          {sub.cancelUrl && (
            <a href={sub.cancelUrl} target="_blank" rel="noreferrer">
              Open cancel page
            </a>
          )}
        </section>
      )}
      {!!sub.sources?.length && (
        <section>
          <h3>Sources</h3>
          <ul className="plain-list">
            {sub.sources.map((source, i) => (
              <li key={`${source.source}-${source.checkedAt ?? i}`}>
                <strong>{source.source}</strong>
                {source.observedOn ? ` · ${dateLabel(source.observedOn)}` : ""}
                {source.checkedAt
                  ? ` · checked ${dateLabel(source.checkedAt.slice(0, 10))}`
                  : ""}
                {source.note ? ` — ${source.note}` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}
      {!!sub.proof?.length && (
        <section>
          <h3>Proof</h3>
          <ul className="plain-list">
            {sub.proof.map((item) => (
              <li key={item.id}>
                <strong>{item.label}</strong>
                <small>
                  {" "}
                  · {item.type === "confirmation_page" ? "confirmation page" : item.type}
                  {item.date ? ` · ${dateLabel(item.date)}` : ""}
                </small>
                {item.excerpt && <p>{item.excerpt}</p>}
                {item.url && (
                  <a href={item.url} target="_blank" rel="noreferrer">
                    Open proof
                  </a>
                )}
                {item.storageId && (
                  <img
                    className="proof-shot"
                    alt={item.label}
                    src={`/api/subscriptions/${sub.id}/proof/${item.id}`}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {!!sub.history?.length && (
        <section>
          <h3>History</h3>
          <ul className="plain-list">
            {sub.history.map((entry) => (
              <li key={`${entry.at}-${entry.note}`}>
                <small>{dateLabel(entry.at.slice(0, 10), true)}</small> {entry.note}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
