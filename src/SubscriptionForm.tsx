import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import type { Subscription, SubscriptionStatus } from "../shared/types";
import { RECORD_SOURCES } from "../shared/types";
import { today } from "../shared/domain";
import { api } from "./api";
import { Modal } from "./components";
import { CATEGORIES, errorText } from "./format";

export function SubscriptionForm({
  initial,
  onClose,
  onSave,
}: {
  initial: Subscription | null;
  onClose: () => void;
  onSave: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    const body = Object.fromEntries(new FormData(e.currentTarget));
    const payload: Record<string, unknown> = {
            ...body,
            price: body.price === "" ? 0 : Number(body.price),
            priceUnknown: body.price === "",
            confirmPrice: body.price !== "",
            confirmActive: body.confirmActive === "on",
            digital: body.digital === "on",
            needsCall: body.needsCall === "on",
            currency: initial?.currency ?? "USD",
            verification: body.verification,
            status: body.status,
            ...(body.paymentLabel ? { paymentLabel: body.paymentLabel } : { paymentLabel: "" }),
            ...(body.verificationNote
              ? { verificationNote: body.verificationNote }
              : { verificationNote: "" }),
            ...(body.cancelPath ? { cancelPath: body.cancelPath } : { cancelPath: "" }),
            ...(body.cancelUrl ? { cancelUrl: body.cancelUrl } : { cancelUrl: "" }),
            ...(body.resumeDate ? { resumeDate: body.resumeDate } : {}),
            ...(body.endDate ? { endDate: body.endDate } : {}),
            ...(body.promoNote
              ? {
                  promo: {
                    note: body.promoNote,
                    ...(body.promoEnds ? { endsOn: body.promoEnds } : {}),
                    ...(body.promoPrice !== ""
                      ? { chargedPrice: Number(body.promoPrice) }
                      : {}),
                  },
                }
              : { promo: null }),
            ...(body.historyNote ? { historyNote: body.historyNote } : {}),
            ...(body.sourceKind
              ? {
                  sources: [
                    ...(initial?.sources ?? []),
                    {
                      source: body.sourceKind,
                      ...(body.sourceDate ? { observedOn: body.sourceDate } : {}),
                      ...(body.sourceNote ? { note: body.sourceNote } : {}),
                      checkedAt: new Date().toISOString(),
                    },
                  ],
                }
              : {}),
            ...(initial?.hasDataToMove !== undefined
              ? { hasDataToMove: initial.hasDataToMove }
              : {}),
    };
    if (payload.resumeDate === "") delete payload.resumeDate;
    if (payload.endDate === "") delete payload.endDate;
    try {
      await api(
        initial ? `/api/subscriptions/${initial.id}` : "/api/subscriptions",
        {
          method: initial ? "PATCH" : "POST",
          body: JSON.stringify(payload),
        },
      );
      await onSave();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      title={initial ? "Edit subscription" : "Add a subscription"}
      onClose={onClose}
    >
      <form className="modal-body form-grid" onSubmit={submit}>
        <p className="small-note span-two">Fields marked * are required.</p>
        <label className="span-two">
          Service name *
          <input
            autoFocus
            name="name"
            placeholder="e.g. Spotify"
            defaultValue={initial?.name}
            required
            maxLength={100}
          />
        </label>
        <label className="span-two">
          Website{" "}
          <span className="optional">Optional, used for logo and links</span>
          <input
            name="domain"
            placeholder="e.g. spotify.com"
            defaultValue={initial?.domain}
            maxLength={160}
          />
        </label>
        <label className="span-two">
          Plan *
          <input
            name="plan"
            placeholder="e.g. Premium Individual"
            defaultValue={initial?.plan}
            required
            maxLength={100}
          />
        </label>
        <label>
          Price ({initial?.currency ?? "USD"}){" "}
          <span className="optional">Blank if it was not observed</span>
          <input
            type="number"
            name="price"
            min="0"
            max="100000000"
            step="0.01"
            placeholder="Leave blank if unknown"
            defaultValue={
              initial?.priceKnown === false ? undefined : initial?.price
            }
          />
        </label>
        <label>
          Billing cycle
          <select name="cycle" defaultValue={initial?.cycle || "monthly"}>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </select>
        </label>
        <label>
          {initial ? "Billing anchor date *" : "Next payment *"}
          <input
            type="date"
            name="nextBilling"
            defaultValue={initial?.nextBilling || today()}
            required
          />
        </label>
        <label>
          Category
          <select
            name="category"
            defaultValue={initial?.category || "Productivity"}
          >
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="checkbox span-two">
          <input
            type="checkbox"
            name="digital"
            defaultChecked={initial?.digital !== false}
          />
          <span>
            Digital service. Uncheck for a car, device cover, gym, or home
            internet.
          </span>
        </label>
        <label>
          Status
          <select
            name="status"
            defaultValue={initial?.status || "active"}
          >
            {(
              [
                ["active", "Active"],
                ["trial", "Trial"],
                ["paused", "Paused"],
                ["canceled_with_access", "Canceled, access remains"],
                ["ended", "Ended"],
                ["expired", "Expired"],
                ["not_subscription", "Not a subscription"],
                ["unconfirmed", "Unconfirmed"],
                ...(initial?.status === "cancel_pending"
                  ? [["cancel_pending", "Cancellation pending"] as [SubscriptionStatus, string]]
                  : []),
              ] as [SubscriptionStatus, string][]
            ).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Verification
          <select
            name="verification"
            defaultValue={initial?.verification || "verified"}
          >
            <option value="verified">Verified</option>
            <option value="unverified">Unverified</option>
          </select>
        </label>
        <label className="span-two">
          What’s missing <span className="optional">Shown when unverified</span>
          <input
            name="verificationNote"
            defaultValue={initial?.verificationNote}
            maxLength={500}
            placeholder="No renewal date on the Amex statement"
          />
        </label>
        <label>
          Access ends
          <input type="date" name="endDate" defaultValue={initial?.endDate} />
        </label>
        <label>
          Resume date <span className="optional">Paused only</span>
          <input type="date" name="resumeDate" defaultValue={initial?.resumeDate} />
        </label>
        <label className="span-two">
          Card label <span className="optional">Last four only, never the full number</span>
          <input
            name="paymentLabel"
            defaultValue={initial?.paymentLabel}
            maxLength={80}
            placeholder="Amex Gold ••1003"
            autoComplete="off"
          />
        </label>
        <label className="span-two">
          How to cancel
          <input
            name="cancelPath"
            defaultValue={initial?.cancelPath}
            maxLength={500}
            placeholder="Settings → Billing → Cancel"
          />
        </label>
        <label className="span-two">
          Cancel link <span className="optional">Optional</span>
          <input
            name="cancelUrl"
            defaultValue={initial?.cancelUrl}
            maxLength={2000}
            placeholder="https://"
          />
        </label>
        <label className="span-two">
          Promo note
          <input
            name="promoNote"
            defaultValue={initial?.promo?.note}
            maxLength={500}
            placeholder="Two months free, $0 invoices in Oct and Nov"
          />
        </label>
        <label>
          Promo ends
          <input type="date" name="promoEnds" defaultValue={initial?.promo?.endsOn} />
        </label>
        <label>
          Charged during promo
          <input
            type="number"
            name="promoPrice"
            min="0"
            step="0.01"
            placeholder="0"
            defaultValue={initial?.promo?.chargedPrice}
          />
        </label>
        <label>
          Source
          <select name="sourceKind" defaultValue="">
            <option value="">No new source</option>
            {RECORD_SOURCES.map((source) => (
              <option key={source}>{source}</option>
            ))}
          </select>
        </label>
        <label>
          Source date
          <input type="date" name="sourceDate" />
        </label>
        <label className="span-two">
          Source note
          <input name="sourceNote" maxLength={300} />
        </label>
        <label className="checkbox span-two">
          <input
            type="checkbox"
            name="needsCall"
            defaultChecked={initial?.needsCall === true}
          />
          <span>Needs your call</span>
        </label>
        <label className="span-two">
          Why it needs a decision
          <input
            name="needsCallReason"
            defaultValue={initial?.needsCallReason}
            maxLength={300}
          />
        </label>
        <label className="span-two">
          Add a history note
          <input
            name="historyNote"
            maxLength={500}
            placeholder="Canceled by MJ Dec 14, access until Dec 24"
          />
        </label>
        <label className="span-two">
          Notes <span className="optional">Optional</span>
          <textarea
            name="notes"
            defaultValue={initial?.notes}
            placeholder="Anything you’d like to remember"
            maxLength={3000}
          />
        </label>
        {initial?.status === "unconfirmed" && (
          <label className="checkbox span-two">
            <input type="checkbox" name="confirmActive" />I checked: this
            subscription and these billing terms are still active.
          </label>
        )}
        {initial && (
          <p className="small-note span-two">
            To record a cancellation or plan change, use the Change tab so Folio
            keeps the before and after terms.
          </p>
        )}
        {error && (
          <div className="notice error span-two" role="alert">
            {error}
          </div>
        )}
        <div className="form-actions span-two">
          <button type="button" className="button secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="button primary" disabled={saving}>
            {saving && <Loader2 size={16} className="spin" />}
            {initial ? "Save changes" : "Add subscription"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
