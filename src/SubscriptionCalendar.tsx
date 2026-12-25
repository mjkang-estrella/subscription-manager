import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Check, ChevronLeft, ChevronRight, Info, X } from "lucide-react";
import type { Subscription } from "../shared/types";
import { money } from "../shared/domain";
import {
  addCalendarMonths,
  calendarChargesInMonth,
  calendarGaps,
  chargesOnDay,
  monthCells,
  monthHeadline,
  upcomingInMonth,
  type CalendarCharge,
} from "../shared/monthCalendar";
import { Logo } from "./components";
import { dateLabel } from "./format";
import "./calendar.css";

type SortKey = "date" | "price" | "name";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function upcomingDateLabel(asOf: string, date: string) {
  const weekday = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    timeZone: "UTC",
  });
  if (date === asOf) return `Today, ${dateLabel(date)}`;
  const tomorrow = new Date(`${asOf}T00:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  if (date === tomorrow.toISOString().slice(0, 10))
    return `Tomorrow, ${dateLabel(date)}`;
  return `${weekday}, ${dateLabel(date)}`;
}

function RollingAmount({
  value,
  currency,
}: {
  value: number;
  currency: string;
}) {
  const formatted = money(value, currency);
  const previous = useRef(formatted);
  const [from, setFrom] = useState(formatted);
  const [rolling, setRolling] = useState(false);

  useEffect(() => {
    if (previous.current === formatted) return;
    if (prefersReducedMotion()) {
      previous.current = formatted;
      setFrom(formatted);
      setRolling(false);
      return;
    }
    setFrom(previous.current);
    setRolling(true);
    previous.current = formatted;
    const timer = window.setTimeout(() => setRolling(false), 520);
    return () => window.clearTimeout(timer);
  }, [formatted]);

  const chars = formatted.split("");
  const prior = from.padStart(formatted.length, " ").split("");
  return (
    <p className="cal-total" aria-live="polite">
      <span className="sr-only">{formatted}</span>
      <span aria-hidden="true" className={`cal-roll ${rolling ? "is-rolling" : ""}`}>
        {chars.map((char, index) => {
          const before = prior[index] ?? char;
          const digit = /\d/.test(char);
          return (
            <span
              key={`${index}-${char}`}
              className={`cal-roll-slot ${digit ? "digit" : "mark"}`}
            >
              {digit ? (
                <span
                  className="cal-roll-strip"
                  style={
                    {
                      "--from": Number(before) || 0,
                      "--to": Number(char),
                    } as CSSProperties
                  }
                >
                  {Array.from({ length: 10 }, (_, n) => (
                    <span key={n}>{n}</span>
                  ))}
                </span>
              ) : (
                char
              )}
            </span>
          );
        })}
      </span>
    </p>
  );
}

function DayMark({
  charges,
  day,
  today,
}: {
  charges: CalendarCharge[];
  day: number;
  today: boolean;
}) {
  if (!charges.length) {
    return (
      <span className={`cal-day-number ${today ? "today" : ""}`}>{day}</span>
    );
  }
  const shown = charges.slice(0, 2);
  const paid = charges.every((charge) => charge.paid);
  const quiet = charges.some((charge) => charge.quiet);
  return (
    <span className={`cal-marks ${quiet ? "quiet" : ""}`}>
      {shown.map((charge, index) => (
        <span
          key={charge.id}
          className="cal-app"
          style={{ "--tilt": `${index === 0 ? -8 : 7}deg` } as CSSProperties}
        >
          <Logo sub={charge.sub} small />
        </span>
      ))}
      {charges.length > 2 && (
        <span className="cal-more">+{charges.length - 2}</span>
      )}
      <span className={`cal-badge ${paid ? "paid" : ""}`}>
        {paid ? <Check size={9} strokeWidth={3} /> : day}
      </span>
    </span>
  );
}

export function SubscriptionCalendar({
  subscriptions,
  asOf,
  currency,
  otherCurrencies,
  onOpen,
  onBack,
  onAddToCalendar,
}: {
  subscriptions: Subscription[];
  asOf: string;
  currency: string;
  otherCurrencies: string[];
  onOpen: (sub: Subscription) => void;
  onBack: () => void;
  onAddToCalendar: () => void;
}) {
  const currentMonth = asOf.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [visibleMonth, setVisibleMonth] = useState(currentMonth);
  const [pageMonth, setPageMonth] = useState(currentMonth);
  const [underMonth, setUnderMonth] = useState(currentMonth);
  const [flip, setFlip] = useState<"next" | "prev" | null>(null);
  const [sort, setSort] = useState<SortKey>("date");
  const [info, setInfo] = useState(false);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const pending = useRef(0);
  const flipping = useRef(false);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);

  const charges = useMemo(
    () => calendarChargesInMonth(subscriptions, visibleMonth, asOf),
    [subscriptions, visibleMonth, asOf],
  );
  const pageCharges = useMemo(
    () => calendarChargesInMonth(subscriptions, pageMonth, asOf),
    [subscriptions, pageMonth, asOf],
  );
  const underCharges = useMemo(
    () => calendarChargesInMonth(subscriptions, underMonth, asOf),
    [subscriptions, underMonth, asOf],
  );
  const headline = monthHeadline(charges, visibleMonth, asOf);
  const gaps = useMemo(
    () => calendarGaps(subscriptions, asOf),
    [subscriptions, asOf],
  );
  const upcoming = useMemo(() => {
    const rows = upcomingInMonth(charges, visibleMonth, asOf);
    return [...rows].sort((a, b) => {
      if (sort === "price")
        return (b.amount ?? -1) - (a.amount ?? -1) || a.date.localeCompare(b.date);
      if (sort === "name")
        return a.sub.name.localeCompare(b.sub.name) || a.date.localeCompare(b.date);
      return a.date.localeCompare(b.date) || a.sub.name.localeCompare(b.sub.name);
    });
  }, [charges, visibleMonth, asOf, sort]);

  const goRef = useRef<(delta: number) => void>(() => {});

  const go = useCallback(
    (delta: number) => {
      if (!delta) return;
      if (flipping.current) {
        pending.current += delta;
        return;
      }
      const next = addCalendarMonths(month, delta);
      setMonth(next);
      setSelectedDay(null);
      if (prefersReducedMotion()) {
        setVisibleMonth(next);
        setPageMonth(next);
        setUnderMonth(next);
        return;
      }
      flipping.current = true;
      if (delta > 0) {
        setUnderMonth(next);
        setFlip("next");
      } else {
        setPageMonth(next);
        setUnderMonth(month);
        setFlip("prev");
      }
    },
    [month],
  );
  goRef.current = go;

  const finishFlip = useCallback(() => {
    flipping.current = false;
    setFlip(null);
    setVisibleMonth(month);
    setPageMonth(month);
    setUnderMonth(month);
    if (pending.current !== 0) {
      const step = pending.current > 0 ? 1 : -1;
      pending.current -= step;
      queueMicrotask(() => goRef.current(step));
    }
  }, [month]);

  useEffect(() => {
    if (!flip) return;
    const timer = window.setTimeout(finishFlip, 800);
    return () => window.clearTimeout(timer);
  }, [flip, finishFlip]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") {
        event.preventDefault();
        go(1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        go(-1);
      } else if (event.key === "Escape") {
        setSelectedDay(null);
        setInfo(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    swipe.current = { x: event.clientX, y: event.clientY };
  };
  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!swipe.current) return;
    const dx = event.clientX - swipe.current.x;
    const dy = event.clientY - swipe.current.y;
    swipe.current = null;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy)) return;
    go(dx < 0 ? 1 : -1);
  };

  const renderPage = (pageMonth: string, pageCharges: CalendarCharge[]) => {
    const year = pageMonth.slice(0, 4);
    const title = new Date(`${pageMonth}-01T12:00:00Z`).toLocaleDateString(
      "en-US",
      { month: "long", timeZone: "UTC" },
    );
    return (
      <>
        <div className="cal-page-head">
          <h2>
            {title} <span>{year}</span>
          </h2>
          <div className="cal-page-nav">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => go(-1)}
            >
              <ChevronLeft size={18} />
            </button>
            <button type="button" aria-label="Next month" onClick={() => go(1)}>
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
        <div className="cal-week" aria-hidden="true">
          {WEEKDAYS.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div className="cal-grid" role="grid" aria-label={`${title} ${year}`}>
          {monthCells(pageMonth).map((cell) => {
            const dayCharges = chargesOnDay(pageCharges, cell.date);
            const today = cell.date === asOf;
            if (!cell.inMonth) {
              return (
                <div
                  key={cell.date}
                  className="cal-cell outside"
                  role="gridcell"
                  aria-hidden="true"
                >
                  {cell.day}
                </div>
              );
            }
            const label = dayCharges.length
              ? `${dateLabel(cell.date)}, ${dayCharges
                  .map((charge) => charge.sub.name)
                  .join(", ")}`
              : dateLabel(cell.date);
            return (
              <button
                key={cell.date}
                type="button"
                className={`cal-cell ${today ? "is-today" : ""} ${
                  dayCharges.length ? "has-charge" : ""
                }`}
                role="gridcell"
                aria-label={label}
                aria-current={today ? "date" : undefined}
                onClick={() =>
                  dayCharges.length
                    ? setSelectedDay(cell.date)
                    : setSelectedDay(null)
                }
              >
                <DayMark
                  charges={dayCharges}
                  day={cell.day}
                  today={today}
                />
              </button>
            );
          })}
        </div>
      </>
    );
  };

  const dayCharges = selectedDay
    ? chargesOnDay(
        calendarChargesInMonth(subscriptions, selectedDay.slice(0, 7), asOf),
        selectedDay,
      )
    : [];

  return (
    <section className="folio-cal" aria-labelledby="cal-title">
      <header className="cal-top">
        <button
          type="button"
          className="cal-icon"
          aria-label="Back to overview"
          onClick={onBack}
        >
          <ChevronLeft size={22} />
        </button>
        <h1 id="cal-title">Subscriptions</h1>
        <button
          type="button"
          className="cal-icon"
          aria-label="About these totals"
          aria-expanded={info}
          onClick={() => setInfo((open) => !open)}
        >
          <Info size={18} />
        </button>
      </header>

      <RollingAmount
        value={headline.amount}
        currency={headline.currency ?? currency}
      />
      <p className="cal-caption">{headline.caption}</p>

      {info && (
        <div className="cal-info" role="note">
          <p>
            Totals use confirmed charges only. Canceled, expired, paused, and
            non-subscription rows stay out. A date that has passed is not treated
            as paid unless a recorded charge matches it.
          </p>
          <button type="button" className="cal-text-btn" onClick={onAddToCalendar}>
            Add to my calendar app
          </button>
        </div>
      )}

      <div
        ref={stage}
        className={`cal-stage ${flip ? `flip-${flip}` : ""}`}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
      >
        <div className="cal-rings" aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => (
            <span key={i} />
          ))}
        </div>
        <div className="cal-stack" aria-hidden="true" />
        <div className="cal-under">{renderPage(underMonth, underCharges)}</div>
        <div className="cal-page">
          <div className="cal-page-front">{renderPage(pageMonth, pageCharges)}</div>
          <div className="cal-page-back" aria-hidden="true" />
        </div>
      </div>

      <div className="cal-upcoming">
        <div className="cal-upcoming-head">
          <h2>Upcoming</h2>
          <label className="cal-sort">
            <span className="sr-only">Sort upcoming charges</span>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as SortKey)}
            >
              <option value="date">By date</option>
              <option value="price">By price</option>
              <option value="name">By name</option>
            </select>
          </label>
        </div>
        {upcoming.length ? (
          <ul>
            {upcoming.map((charge) => (
              <li key={charge.id}>
                <button type="button" onClick={() => onOpen(charge.sub)}>
                  <Logo sub={charge.sub} />
                  <span>
                    <strong>{charge.sub.name}</strong>
                    <small>
                      {upcomingDateLabel(asOf, charge.date)}
                      {charge.quiet && charge.note ? ` · ${charge.note}` : ""}
                      {charge.paid ? " · Paid" : ""}
                    </small>
                  </span>
                  <strong>
                    {charge.amount === null
                      ? "Unknown"
                      : money(charge.amount, charge.currency)}
                  </strong>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="cal-empty">No upcoming charges in this month.</p>
        )}
      </div>

      {(gaps.length > 0 || otherCurrencies.length > 0) && (
        <aside className="cal-quiet">
          {otherCurrencies.length > 0 && (
            <p>
              Totals show {currency} only. Also in this workspace:{" "}
              {otherCurrencies.join(", ")}.
            </p>
          )}
          {gaps.length > 0 && (
            <details>
              <summary>
                {gaps.length} row{gaps.length === 1 ? "" : "s"} not counted
              </summary>
              <ul>
                {gaps.map((gap) => (
                  <li key={gap.sub.id}>
                    <button type="button" onClick={() => onOpen(gap.sub)}>
                      {gap.sub.name}
                    </button>
                    <span>{gap.reason}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </aside>
      )}

      {selectedDay && (
        <div className="cal-sheet" role="dialog" aria-modal="true" aria-labelledby="cal-day-title">
          <button
            type="button"
            className="cal-sheet-dismiss"
            aria-label="Close day charges"
            onClick={() => setSelectedDay(null)}
          />
          <div className="cal-sheet-card">
            <button
              type="button"
              className="cal-sheet-close"
              aria-label="Close day charges"
              onClick={() => setSelectedDay(null)}
            >
              <X size={16} />
            </button>
            <h2 id="cal-day-title">{dateLabel(selectedDay, true)}</h2>
            <ul>
              {dayCharges.map((charge) => (
                <li key={charge.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDay(null);
                      onOpen(charge.sub);
                    }}
                  >
                    <Logo sub={charge.sub} />
                    <span>
                      <strong>{charge.sub.name}</strong>
                      <small>
                        {charge.paid
                          ? "Paid"
                          : charge.quiet
                            ? charge.note || "Needs review"
                            : "Projected"}
                      </small>
                    </span>
                    <strong>
                      {charge.amount === null
                        ? "Unknown"
                        : money(charge.amount, charge.currency)}
                    </strong>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
