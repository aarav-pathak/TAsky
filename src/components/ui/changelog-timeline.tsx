"use client";

import * as React from "react";
import { Bell, ChevronDown, Pin, X } from "lucide-react";

export type ChangelogCategory = "new" | "improved" | "fixed";

export interface ChangelogEntry {
  id: string;
  /** ISO date, e.g. "2026-10-04". */
  date: string;
  category: ChangelogCategory;
  title: string;
  summary?: string;
  href?: string;
  actionLabel?: string;
}

export interface ChangelogStatus {
  commit?: string;
  /** Branch or tag, shown as ref@commit. */
  ref?: string;
  deployedAt?: string | Date;
  note?: React.ReactNode;
}

type DivProps = React.ComponentPropsWithRef<"div">;
type ContainerProps = { [Key in keyof DivProps as Key extends "title" ? never : Key]: DivProps[Key] };

export type ChangelogTimelineProps = ContainerProps & {
  entries: ChangelogEntry[];
  title?: React.ReactNode;
  icon?: React.ReactNode;
  status?: ChangelogStatus;
  /** Rows before the list scrolls; half of the next headline remains visible. */
  visibleEntries?: number;
  historyHref?: string;
  historyLabel?: string;
  onHistoryClick?: () => void;
  onEntryAction?: (entry: ChangelogEntry) => void;
  onClose?: () => void;
  expandOnHover?: boolean;
  expanded?: string | null;
  defaultExpanded?: string | null;
  onExpandedChange?: (id: string | null) => void;
  /** A pinned row holds the single expansion until unpinned. */
  pinned?: string | null;
  defaultPinned?: string | null;
  onPinnedChange?: (id: string | null) => void;
  categoryLabels?: Record<ChangelogCategory, string>;
};

const DEFAULT_CATEGORY = {
  new: { label: "new", mark: "+", chip: "border-[#5E3A5C]/40 bg-[#30242F]/60 text-[#5E3A5C] dark:text-[#F3F3EE]", color: "var(--color-chart-1, #5E3A5C)" },
  improved: { label: "update", mark: "~", chip: "border-[#A1A19A]/35 bg-[#A1A19A]/15 text-[#5E3A5C] dark:text-[#A1A19A]", color: "var(--color-chart-2, #A1A19A)" },
  fixed: { label: "done", mark: "!", chip: "border-[#d97706]/30 bg-[#d97706]/10 text-[#b45309] dark:text-[#f59e0b]", color: "var(--color-chart-3, #d97706)" },
} as const;

const MONTH_LABEL = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

function relativeTime(value: string | Date, now: number) {
  const then = typeof value === "string" ? Date.parse(value) : value.getTime();
  if (Number.isNaN(then)) return null;
  const minutes = Math.max(0, Math.round((now - then) / 60000));
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
}

function useNow(enabled: boolean) {
  const [now, setNow] = React.useState(0);
  React.useEffect(() => {
    if (!enabled) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 60_000);
    return () => window.clearInterval(timer);
  }, [enabled]);
  return now;
}

export function ChangelogTimeline({
  entries,
  title = "Notifications",
  icon,
  status,
  visibleEntries = 8,
  historyHref,
  historyLabel = "Mark all read",
  onHistoryClick,
  onEntryAction,
  onClose,
  expandOnHover = true,
  expanded,
  defaultExpanded = null,
  onExpandedChange,
  pinned,
  defaultPinned = null,
  onPinnedChange,
  categoryLabels,
  ref,
  className,
  ...rest
}: ChangelogTimelineProps) {
  const [localExpanded, setLocalExpanded] = React.useState(defaultExpanded ?? defaultPinned);
  const [localPinned, setLocalPinned] = React.useState(defaultPinned);
  const [layout, setLayout] = React.useState({ top: 0, height: 0, start: 0, length: 0, maxHeight: undefined as number | undefined });
  const stageRef = React.useRef(null as HTMLDivElement | null);
  const listRef = React.useRef(null as HTMLOListElement | null);
  const hoverFrame = React.useRef(0);
  const leaveTimer = React.useRef(0);
  const pendingHover = React.useRef(null as string | null);
  const titleId = React.useId();
  const idPrefix = React.useId();
  const now = useNow(Boolean(status?.deployedAt));
  const sorted = React.useMemo(() => entries.slice().sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0), [entries]);
  const requestedExpanded = expanded === undefined ? localExpanded : expanded;
  const activeId = sorted.some((entry) => entry.id === requestedExpanded) ? requestedExpanded : null;
  const requestedPin = pinned === undefined ? localPinned : pinned;
  const pinnedId = requestedPin === activeId ? activeId : null;
  const activeEntry = sorted.find((entry) => entry.id === activeId);
  const oldest = sorted[sorted.length - 1];
  const deployed = status?.deployedAt && now ? relativeTime(status.deployedAt, now) : null;
  const count = Number.isFinite(visibleEntries) ? Math.max(1, Math.floor(visibleEntries)) : 8;

  const updateExpanded = (id: string | null) => {
    if (id === activeId) return;
    if (expanded === undefined) setLocalExpanded(id);
    onExpandedChange?.(id);
  };
  const updatePinned = (id: string | null) => {
    if (pinned === undefined) setLocalPinned(id);
    onPinnedChange?.(id);
  };
  const actions = React.useRef({ updateExpanded, pinnedId, expandOnHover });
  React.useLayoutEffect(() => { actions.current = { updateExpanded, pinnedId, expandOnHover }; });

  const cancelPending = () => {
    window.clearTimeout(leaveTimer.current);
    window.cancelAnimationFrame(hoverFrame.current);
    hoverFrame.current = 0;
  };
  const preview = (id: string) => {
    window.clearTimeout(leaveTimer.current);
    if (!expandOnHover || pinnedId) return;
    pendingHover.current = id;
    if (hoverFrame.current) return;
    hoverFrame.current = window.requestAnimationFrame(() => {
      hoverFrame.current = 0;
      if (actions.current.expandOnHover && !actions.current.pinnedId) actions.current.updateExpanded(pendingHover.current);
    });
  };
  const leave = () => {
    window.cancelAnimationFrame(hoverFrame.current);
    hoverFrame.current = 0;
    window.clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(() => {
      const focused = listRef.current?.querySelector(":focus-visible");
      if (!actions.current.pinnedId && !focused) actions.current.updateExpanded(null);
    }, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 120);
  };
  const togglePin = (id: string) => {
    cancelPending();
    const next = pinnedId === id ? null : id;
    updatePinned(next);
    updateExpanded(next);
  };

  React.useEffect(() => () => {
    window.clearTimeout(leaveTimer.current);
    window.cancelAnimationFrame(hoverFrame.current);
  }, []);

  React.useLayoutEffect(() => {
    const stage = stageRef.current;
    const list = listRef.current;
    if (!stage || !list) return;
    let frame = 0;
    let live = true;
    const rows = Array.from(list.querySelectorAll("[data-entry]")) as HTMLLIElement[];
    const measure = () => {
      frame = 0;
      if (!live) return;
      const origin = stage.getBoundingClientRect().top;
      const firstNode = rows[0]?.querySelector("[data-node]")?.getBoundingClientRect();
      const lastNode = rows.at(-1)?.querySelector("[data-node]")?.getBoundingClientRect();
      const activeIndex = rows.findIndex((item) => item.dataset.entryId === activeId);
      const activeRow = rows[activeIndex];
      const row = activeRow?.getBoundingClientRect();
      const bodyHeight = activeRow?.querySelector("[data-entry-body]")?.getBoundingClientRect().height ?? 0;
      const fullHeight = activeRow?.querySelector("[data-entry-copy]")?.getBoundingClientRect().height ?? 0;
      const precedingHeight = rows.slice(0, Math.max(0, activeIndex)).reduce((height, item) => height + (item.querySelector("[data-entry-body]")?.getBoundingClientRect().height ?? 0), 0);
      const peek = rows[count];
      const peekBox = peek?.getBoundingClientRect();
      const peekHeader = peek?.querySelector("[data-entry-trigger]")?.getBoundingClientRect();
      const next = {
        top: row ? row.top - origin - precedingHeight : 0,
        height: row ? row.height - bodyHeight + fullHeight : 0,
        start: firstNode ? firstNode.top + firstNode.height / 2 - origin : 0,
        length: firstNode && lastNode ? lastNode.top + lastNode.height / 2 - firstNode.top - firstNode.height / 2 : 0,
        maxHeight: peekBox && peekHeader ? peekBox.top - origin + peekHeader.height / 2 : undefined,
      };
      setLayout((previous) => Object.keys(next).every((key) => previous[key as keyof typeof next] === next[key as keyof typeof next]) ? previous : next);
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(measure); };
    measure();
    const observer = new ResizeObserver(schedule);
    observer.observe(stage);
    rows.forEach((row) => observer.observe(row));
    document.fonts?.ready.then(schedule).catch(() => undefined);
    return () => { live = false; observer.disconnect(); window.cancelAnimationFrame(frame); };
  }, [activeId, entries, count]);

  let lastMonth = "";
  return (
    <div {...rest} ref={ref} role="region" aria-labelledby={titleId} data-slot="changelog-timeline" data-expanded={activeId ?? ""} data-pinned={pinnedId ?? ""} data-autoplay="false" className={cx("flex w-full max-w-2xl flex-col rounded-2xl border border-border bg-card text-card-foreground shadow-lg", className)}>
      <style>{`
        [data-slot="changelog-timeline"] [data-entry-body] { display:grid; grid-template-rows:0fr; transition:grid-template-rows 220ms ease-out; }
        [data-slot="changelog-timeline"] [data-entry-body][data-open="true"] { grid-template-rows:1fr; }
        [data-slot="changelog-timeline"] [data-rail-highlight] { transition:transform 260ms ease-out, background-color 260ms ease-out, opacity 150ms ease-out; }
        [data-slot="changelog-timeline"] [data-node-core] { transition:transform 200ms ease-out; }
        @media (prefers-reduced-motion: reduce) {
          [data-slot="changelog-timeline"] *, [data-slot="changelog-timeline"] *::before, [data-slot="changelog-timeline"] *::after { animation:none !important; transition:none !important; }
        }
      `}</style>

      <div className="flex shrink-0 items-start justify-between gap-3 px-4 py-3 border-b border-border/60">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-xl border border-border bg-background text-[#5E3A5C] dark:text-[#A1A19A]">
            {icon ?? <Bell className="size-4" />}
          </span>
          <div>
            <h2 id={titleId} className="text-[15px] font-semibold tracking-tight">{title}</h2>
            {oldest ? (
              <p className="text-[11px] text-muted-foreground">{sorted.length} {sorted.length === 1 ? "update" : "updates"}</p>
            ) : (
              <p className="text-[11px] text-muted-foreground">Workspace activity</p>
            )}
          </div>
        </div>
        {onClose ? (
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer">
            <X className="size-4" />
          </button>
        ) : (
          <span className="mt-1 text-[10px] text-muted-foreground">Hover to read · click to pin</span>
        )}
      </div>

      {status && (
        <div className="shrink-0 px-4 pt-2.5 pb-1.5">
          <div data-live-status className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-muted/40 px-3 py-1.5 font-mono text-[10px] text-muted-foreground">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-[#5E3A5C] dark:bg-[#A1A19A]" />
            <span className="font-medium text-foreground">live</span>
            {status.commit && <><span aria-hidden="true">/</span><span className="text-foreground/80">{status.ref ? `${status.ref} · ` : ""}{status.commit}</span></>}
            {deployed && <><span aria-hidden="true">·</span><span>{deployed}</span></>}
            {status.note && <><span aria-hidden="true">·</span><span>{status.note}</span></>}
          </div>
        </div>
      )}

      <div data-list-viewport className="min-h-0 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ maxHeight: layout.maxHeight }}>
        <div ref={stageRef} data-rail-stage className="relative px-4 pb-2 pt-1">
          <span data-rail-base aria-hidden="true" className="pointer-events-none absolute left-[25px] w-0.5 bg-border" style={{ top: layout.start, height: layout.length }} />
          <span data-rail-highlight aria-hidden="true" className="pointer-events-none absolute left-[24.5px] top-0 z-[1] h-px w-[3px] origin-top rounded-full" style={{ transform: `translateY(${layout.top}px) scaleY(${layout.height})`, backgroundColor: activeEntry ? DEFAULT_CATEGORY[activeEntry.category].color : "var(--color-primary)", opacity: activeId ? 1 : 0 }} />
          <ol
            ref={listRef}
            data-entry-list
            onPointerMove={(event) => {
              if (event.pointerType === "touch") return;
              const target = (event.target as Element).closest("[data-entry]") as HTMLElement | null;
              if (target?.dataset.entryId) preview(target.dataset.entryId);
              else window.clearTimeout(leaveTimer.current);
            }}
            onPointerEnter={() => window.clearTimeout(leaveTimer.current)}
            onPointerLeave={leave}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) leave();
            }}
          >
            {sorted.map((entry, index) => {
              const month = entry.date.slice(0, 7);
              const showMonth = month !== lastMonth;
              lastMonth = month;
              const date = new Date(`${entry.date}T00:00:00Z`);
              const monthLabel = Number.isNaN(date.getTime()) ? month : MONTH_LABEL.format(date);
              const category = DEFAULT_CATEGORY[entry.category];
              const catLabel = categoryLabels?.[entry.category] ?? category.label;
              const open = activeId === entry.id;
              const isPinned = pinnedId === entry.id;
              const bodyId = `${idPrefix}-body-${index}`;
              const triggerId = `${idPrefix}-trigger-${index}`;

              return (
                <React.Fragment key={entry.id}>
                  {showMonth && (
                    <li data-month className="flex h-5 items-center pl-9 font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                      {monthLabel}
                    </li>
                  )}
                  <li data-entry data-entry-id={entry.id} data-category={entry.category} data-open={open} className={cx("relative rounded-lg transition-colors duration-200 motion-reduce:transition-none", open && "bg-muted/65")}>
                    <button
                      type="button"
                      id={triggerId}
                      data-entry-trigger={entry.id}
                      aria-expanded={open}
                      aria-pressed={isPinned}
                      aria-controls={bodyId}
                      title={entry.title}
                      onFocus={() => {
                        window.clearTimeout(leaveTimer.current);
                        if (!pinnedId) updateExpanded(entry.id);
                      }}
                      onClick={() => togglePin(entry.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") { event.preventDefault(); cancelPending(); updatePinned(null); updateExpanded(null); return; }
                        const direction = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
                        if (!direction && event.key !== "Home" && event.key !== "End") return;
                        event.preventDefault();
                        const buttons = Array.from(listRef.current?.querySelectorAll("[data-entry-trigger]") ?? []) as HTMLButtonElement[];
                        const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (index + direction + buttons.length) % buttons.length;
                        buttons[next]?.focus();
                      }}
                      className="grid min-h-8 w-full grid-cols-[20px_38px_66px_minmax(0,1fr)_14px] items-center gap-2 rounded-lg pr-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring cursor-pointer"
                    >
                      <span data-node aria-hidden="true" className="relative z-10 flex size-5 items-center justify-center" style={{ color: open ? category.color : "var(--color-muted-foreground)" }}>
                        <span data-node-core className="relative size-2 rounded-full bg-current ring-[3px] ring-card" style={{ transform: open ? "scale(1.35)" : "scale(1)", opacity: open ? 1 : 0.45 }} />
                      </span>
                      <time dateTime={entry.date} className="font-mono text-[10px] tabular-nums text-muted-foreground">{entry.date.slice(5).replace("-", ".")}</time>
                      <span className={cx("justify-self-start whitespace-nowrap rounded border px-1 py-px font-mono text-[9px] font-medium lowercase", open ? category.chip : "border-border bg-muted/40 text-muted-foreground")}>{category.mark} {catLabel}</span>
                      <span className={cx("truncate text-[12px] leading-5", open ? "font-semibold text-foreground" : "font-medium text-foreground/85")}>{entry.title}</span>
                      {isPinned ? <Pin data-pin-mark aria-label="Pinned" className="size-3 text-foreground" /> : <ChevronDown aria-hidden="true" className={cx("size-3 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} />}
                    </button>
                    <div id={bodyId} role="region" aria-labelledby={triggerId} aria-hidden={!open} inert={!open} data-entry-body data-open={open}>
                      <div className="min-h-0 overflow-hidden">
                        <div data-entry-copy className="pb-3 pl-9 pr-5 pt-0.5">
                          {entry.summary && <p className="text-xs leading-[18px] text-muted-foreground break-words">{entry.summary}</p>}
                          {entry.href && (
                            onEntryAction ? (
                              <button
                                type="button"
                                onClick={() => onEntryAction(entry)}
                                className="mt-1.5 inline-block rounded-sm text-[11px] font-medium text-[#5E3A5C] dark:text-[#A1A19A] underline underline-offset-4 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                              >
                                {entry.actionLabel || "Open in workspace"}
                              </button>
                            ) : (
                              <a href={entry.href} target="_blank" rel="noreferrer" className="mt-1.5 inline-block rounded-sm text-[11px] font-medium underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                                {entry.actionLabel || "Read update"}
                                <span className="sr-only">: {entry.title}</span>
                              </a>
                            )
                          )}
                          {!entry.summary && !entry.href && <p className="text-xs leading-[18px] text-muted-foreground">{entry.title}</p>}
                        </div>
                      </div>
                    </div>
                  </li>
                </React.Fragment>
              );
            })}
          </ol>
          {sorted.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted-foreground">You&apos;re all caught up.</p>}
        </div>
      </div>

      {(historyHref || onHistoryClick) && (
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border px-4 py-2">
          {onHistoryClick ? (
            <button
              type="button"
              onClick={onHistoryClick}
              className="flex items-center gap-1.5 rounded text-[11px] font-medium text-[#5E3A5C] dark:text-[#A1A19A] hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              {historyLabel}
            </button>
          ) : (
            <a href={historyHref} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 rounded text-[11px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {historyLabel}
            </a>
          )}
          <span className="text-[10px] text-muted-foreground">{pinnedId ? "Pinned · click again to release" : "Click to pin · Open to jump"}</span>
        </div>
      )}
      <p role="status" aria-live="polite" className="sr-only">{pinnedId ? `Pinned: ${activeEntry?.title}` : "No notification pinned."}</p>
    </div>
  );
}

export default ChangelogTimeline;
