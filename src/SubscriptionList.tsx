import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Download,
  Layers3,
  Search,
  Upload,
} from "lucide-react";
import type { Category, Subscription } from "../shared/types";
import { isCurrent, money, nextRenewal, today } from "../shared/domain";
import { chargeAmount, isVerified, statusText } from "../shared/ledger";
import { Logo, UsageBadge } from "./components";
import { dateLabel, per } from "./format";
import {
  categoriesPresent,
  sortSubscriptions,
  type SortDir,
  type SortKey,
} from "./model";

export function useMediaQuery(query: string) {
  const get = () =>
    typeof window !== "undefined" && window.matchMedia(query).matches;
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setMatches(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return matches;
}

export function renewalCell(s: Subscription, asOf = today()) {
  if (s.removedAt)
    return { main: "Removed", sub: "Absent from the last full sync" };
  if (s.status === "not_subscription")
    return { main: "Not a subscription", sub: "Excluded from costs" };
  if (s.status === "unconfirmed" || (s.status === "active" && !isVerified(s)) || (s.status === "trial" && !isVerified(s)))
    return {
      main: s.status === "unconfirmed" ? "Needs confirmation" : "Unverified",
      sub: s.verificationNote || "Not included in confirmed totals",
    };
  if (s.status === "paused")
    return {
      main: "Paused",
      sub: s.resumeDate ? `Resume ${dateLabel(s.resumeDate)}` : "No resume date yet",
    };
  if (!isCurrent(s, asOf))
    return {
      main: statusText(s),
      sub: s.endDate ? `Ended ${dateLabel(s.endDate)}` : "",
    };
  if (
    (s.status === "cancel_pending" || s.status === "canceled_with_access") &&
    s.endDate
  )
    return {
      main: `Access until ${dateLabel(s.endDate)}`,
      sub: "No further charges",
    };
  if (s.status === "canceled_with_access" || s.status === "cancel_pending")
    return { main: "Canceled", sub: "End date still missing" };
  const r = nextRenewal(s, asOf);
  return {
    main: r ? dateLabel(r) : "None projected",
    sub: s.scheduledChange
      ? `${s.scheduledChange.plan} from ${dateLabel(s.scheduledChange.effectiveDate)}`
      : s.cycle === "yearly"
        ? "Annual renewal"
        : "Monthly",
  };
}

function priceLine(s: Subscription, asOf = today()) {
  const amount = chargeAmount(s, asOf);
  if (s.priceKnown === false || s.cycleKnown === false || amount === null)
    return "Unknown price";
  const promo =
    s.promo && (!s.promo.endsOn || s.promo.endsOn >= asOf) ? " promo" : "";
  return `${money(amount, s.currency)} per ${per(s.cycle)}${promo}`;
}

const DEFAULT_DIR: Record<SortKey, SortDir> = {
  renewal: "asc",
  cost: "desc",
  name: "asc",
};

export function SubscriptionList({
  subscriptions,
  onOpen,
  onAddData,
  onExport,
  readOnly = false,
}: {
  readOnly?: boolean;
  subscriptions: Subscription[];
  onOpen: (s: Subscription) => void;
  onAddData: () => void;
  onExport: () => void;
}) {
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState("all"),
    [category, setCategory] = useState<Category | "all">("all"),
    [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({
      key: "renewal",
      dir: "asc",
    });
  const phone = useMediaQuery("(max-width: 760px)");
  const cats = categoriesPresent(subscriptions);
  const catKey = cats.join("|");
  useEffect(() => {
    if (category !== "all" && !catKey.split("|").includes(category))
      setCategory("all");
  }, [catKey, category]);
  const q = query.trim().toLowerCase();
  const filtered = sortSubscriptions(
    subscriptions.filter(
      (s) =>
        (category === "all" || s.category === category) &&
        (status === "all" ||
          (status === "current"
            ? isCurrent(s)
            : status === "unconfirmed"
              ? s.status === "unconfirmed"
              : s.status !== "unconfirmed" && !isCurrent(s))) &&
        `${s.name} ${s.plan} ${s.category}`.toLowerCase().includes(q),
    ),
    sort.key,
    sort.dir,
  );
  const setKey = (key: SortKey) =>
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === "asc" ? "desc" : "asc" }
        : { key, dir: DEFAULT_DIR[key] },
    );
  const ariaSort = (key: SortKey) =>
    sort.key === key
      ? sort.dir === "asc"
        ? "ascending"
        : "descending"
      : "none";
  const SortHead = ({ k, label }: { k: SortKey; label: string }) => (
    <th aria-sort={ariaSort(k)}>
      <button className="sort-head" onClick={() => setKey(k)}>
        {label}
        {sort.key === k &&
          (sort.dir === "asc" ? (
            <ArrowUp size={12} />
          ) : (
            <ArrowDown size={12} />
          ))}
      </button>
    </th>
  );

  return (
    <section className="panel subscriptions-panel">
      <div className="panel-heading">
        <div className="inline-heading">
          <h2>{readOnly ? "Subscriptions" : "Your subscriptions"}</h2>
          <span className="count-pill">{subscriptions.length}</span>
        </div>
        <button className="text-button" onClick={onExport}>
          <Download size={15} />
          Export
        </button>
      </div>
      <div className="table-tools">
        {cats.length > 1 && (
          <div
            className="table-tabs"
            role="group"
            aria-label="Filter by category"
          >
            {(["all", ...cats] as const).map((c) => (
              <button
                key={c}
                className={category === c ? "selected" : ""}
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
              >
                {c === "all" ? "All" : c}
              </button>
            ))}
          </div>
        )}
        <div className="table-controls">
          <select
            className="sort-box"
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="current">Current</option>
            <option value="unconfirmed">Needs confirmation</option>
            <option value="ended">Ended</option>
          </select>
          <label className="search-box">
            <Search size={16} />
            <input
              placeholder="Search…"
              aria-label="Search subscriptions"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {phone && (
            <label className="sort-box">
              <span className="sr-only">Sort subscriptions</span>
              <select
                aria-label="Sort subscriptions"
                value={`${sort.key}:${sort.dir}`}
                onChange={(e) => {
                  const [key, dir] = e.target.value.split(":") as [
                    SortKey,
                    SortDir,
                  ];
                  setSort({ key, dir });
                }}
              >
                <option value="renewal:asc">Next renewal</option>
                <option value="cost:desc">Highest cost</option>
                <option value="cost:asc">Lowest cost</option>
                <option value="name:asc">Name A–Z</option>
              </select>
            </label>
          )}
        </div>
      </div>

      {phone ? (
        <ul className="subscription-cards" aria-label="Subscriptions">
          {filtered.map((s) => {
            const r = renewalCell(s);
            return (
              <li key={s.id}>
                <button
                  className={`subscription-card ${!isCurrent(s) ? "is-ended" : ""}`}
                  onClick={() => onOpen(s)}
                  aria-label={`${s.name}, ${priceLine(s)}, ${r.main}`}
                >
                  <Logo sub={s} />
                  <span className="card-name">
                    <strong>{s.name}</strong>
                    <small>
                      {s.plan || "Plan unknown"}
                      {s.paymentLabel ? ` · ${s.paymentLabel}` : ""}
                    </small>
                  </span>
                  <span className="card-cost">
                    <strong>
                      {chargeAmount(s) === null
                        ? "Unknown"
                        : money(chargeAmount(s)!, s.currency)}
                    </strong>
                    <small>
                      /
                      {s.cycleKnown === false || !isVerified(s)
                        ? "unverified"
                        : per(s.cycle)}
                    </small>
                  </span>
                  <span className="card-meta">
                    <span>{r.main}</span>
                    <UsageBadge sub={s} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <SortHead k="name" label="Subscription" />
                <SortHead k="cost" label="Cost" />
                <SortHead k="renewal" label="Next renewal" />
                <th>Usage</th>
                <th aria-label="View details" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => {
                const r = renewalCell(s);
                return (
                  <tr
                    key={s.id}
                    className={!isCurrent(s) ? "is-ended" : ""}
                    onClick={() => onOpen(s)}
                  >
                    <td>
                      <div className="service-cell">
                        <Logo sub={s} />
                        <div>
                          <button
                            className="service-name"
                            aria-label={`View ${s.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpen(s);
                            }}
                          >
                            {s.name}
                          </button>
                          <small>
                      {s.plan || "Plan unknown"}
                      {s.paymentLabel ? ` · ${s.paymentLabel}` : ""}
                    </small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <strong className="price">
                        {chargeAmount(s) === null
                          ? "Unknown"
                          : money(chargeAmount(s)!, s.currency)}
                      </strong>
                      <small>
                        /
                        {s.cycleKnown === false || !isVerified(s)
                          ? "unverified"
                          : per(s.cycle)}
                      </small>
                    </td>
                    <td>
                      <span>{r.main}</span>
                      <small>{r.sub}</small>
                    </td>
                    <td>
                      <UsageBadge sub={s} />
                    </td>
                    <td>
                      <ChevronRight size={16} className="row-chevron" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!filtered.length && (
        <div className="empty-state">
          <Layers3 size={27} />
          <h3>
            {q || readOnly
              ? "No matching subscriptions"
              : "A little breathing room."}
          </h3>
          <p>
            {q || readOnly
              ? "Try a different name, category, or status."
              : "Import a statement or receipts, or add one yourself."}
          </p>
          {!q && !readOnly && (
            <button className="button secondary" onClick={onAddData}>
              Add data
            </button>
          )}
        </div>
      )}
      <div className="table-footer">
        <span>
          {filtered.length} shown · {subscriptions[0]?.currency ?? "USD"}
        </span>
        {!readOnly && (
          <button className="text-button" onClick={onAddData}>
            <Upload size={14} />
            Add data
          </button>
        )}
      </div>
    </section>
  );
}
