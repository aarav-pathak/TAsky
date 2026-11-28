"use client";

import * as React from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Database } from "lucide-react";

/**
 * Default referral URL for 21st.dev actions.
 */
export const TWENTY_FIRST_REFERRAL_URL = "https://21st.dev/?ref=mdruhulhasan";

/**
 * Combines conditional class names with Tailwind conflict resolution.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Connection status label shown in the live node status pill.
 */
export type DataConnectorStatus = "Ready" | "Synced" | "Streaming";

/**
 * Configuration for a single floating database or data warehouse connector node.
 */
export interface DataConnectorItem {
  /** Unique identifier for the connector node. */
  id: string;
  /** Display name of the database or warehouse. */
  name: string;
  /** Live readiness state displayed on selection or hover. */
  status: DataConnectorStatus;
  /** Measured round-trip query latency in milliseconds. */
  latencyMs: number;
  /** Horizontal side where the node sits around the central stack. */
  side: "left" | "right";
  /** Vertical tier on the left or right circuit rail. */
  slot: "top" | "middle" | "bottom";
  /** Vector icon component or element rendered inside the floating node. */
  icon: React.ReactNode | React.ComponentType<{ className?: string }>;
}

/**
 * Props for the DataConnectorShowcase component.
 */
export interface DataConnectorShowcaseProps {
  /** Label text rendered inside the top pill badge. */
  badge?: string;
  /** Optional icon rendered inside the top pill badge. */
  badgeIcon?: React.ReactNode;
  /** Main centered heading text. */
  title?: string;
  /** Supporting two-line description below the heading. */
  description?: string;
  /** Label text on the primary action button. */
  ctaLabel?: string;
  /** Destination URL for the primary action button. */
  ctaHref?: string;
  /** Destination URL for the bottom central hub button. */
  hubHref?: string;
  /** Six database or warehouse connectors rendered around the circuit hub. */
  connectors?: DataConnectorItem[];
  /** Optional connector identifier active on initial render. */
  defaultActiveId?: string | null;
  /** Controls whether the live status pill renders when a node is active. */
  showStatusPill?: boolean;
  /** Controls whether the active circuit path animates a signal pulse. */
  animatePulse?: boolean;
  /** Additional class names applied to the outer section wrapper. */
  className?: string;
  /** Optional click handler for the primary action button. */
  onCtaClick?: () => void;
  /** Optional click handler for the bottom central hub link. */
  onHubClick?: () => void;
  /** Callback fired when a connector node is clicked or toggled. */
  onSelectConnector?: (connector: DataConnectorItem | null) => void;
}

function renderIcon(
  icon: React.ReactNode | React.ComponentType<{ className?: string }> | undefined,
  defaultClassName: string
): React.ReactNode {
  if (!icon) return null;
  if (React.isValidElement(icon)) return icon;
  if (
    typeof icon === "function" ||
    (typeof icon === "object" && icon !== null && "$$typeof" in icon)
  ) {
    const Component = icon as React.ComponentType<{ className?: string }>;
    return <Component className={defaultClassName} />;
  }
  return null;
}

function OracleVectorIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn("h-6 w-6 text-red-600 dark:text-red-500", className)}
    >
      <rect
        x="2"
        y="7"
        width="20"
        height="10"
        rx="5"
        stroke="currentColor"
        strokeWidth="2.75"
      />
    </svg>
  );
}

function PostgresVectorIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn("h-6 w-6 text-blue-600 dark:text-blue-400", className)}
    >
      <path
        d="M16.9 4.6c-1.8-.9-3.6-.5-4.9.1-1.3-.6-3.1-1-4.9-.1-2.8 1.5-4.2 5.4-2.9 9.5.9 2.9 2.8 4 4.1 2.8.8-.8.7-2.4.7-3.7 0-.7.3-1.2 1-1.2.8 0 1.4.9 1.4 2.2v5.1c0 1.6.9 2.6 2.3 2.6 1.3 0 2.1-.9 2.1-2.2 0-.7-.5-1.2-1.2-1.2s-1 .5-1 1c0 .4-.2.7-.6.7-.4 0-.7-.4-.7-1.2v-4.8c1.3-.4 2.5-1.5 3.1-3.3 1.3-3.5.3-7-2.1-8.8l-.4-.4Z"
        fill="currentColor"
      />
      <circle cx="8.6" cy="10.4" r="1" className="fill-background dark:fill-secondary" />
      <circle cx="15.4" cy="10.4" r="1" className="fill-background dark:fill-secondary" />
    </svg>
  );
}

function MySqlVectorIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn("h-6 w-6 text-sky-700 dark:text-sky-400", className)}
    >
      <path
        d="M20.6 18.6c-2-.5-3.4-1.7-4.5-3.5-.7-1.2-1.4-2.6-2.3-4.3-1.2-2.4-2.9-4.6-5.5-5.5-1.7-.6-3.3-.4-4.6.6-.4.3-.7.1-.6-.3.1-.7.7-1.6 1.6-2.1.4-.2.2-.7-.2-.6-1.4.4-2.6 1.2-3.2 2.5-.4.9-.3 1.9.1 2.7.9 1.6 2.6 2.4 4.2 3 2.3.8 4 2.6 5.2 4.8 1 1.8 2.2 3.3 3.9 4.2.9.5 1.9.6 2.9.2-.7-.5-1.1-1.1-1-1.7 0-.5.4-.8 1-.7 1.2.2 2.3.7 3.3 1.4.3.2.5-.1.3-.4-.4-.7-1.1-1.2-1.9-1.5l.3.2Z"
        fill="currentColor"
      />
      <path
        d="M7.6 7.4c1.4 1.3 2.7 3.2 3.8 5.2 1 1.8 2.1 3.6 3.7 4.8"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        className="opacity-45"
      />
    </svg>
  );
}

function BigQueryVectorIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn("h-6 w-6 text-blue-500 dark:text-blue-400", className)}
    >
      <path
        d="M12 2.2 20.5 7.1v9.8L12 21.8l-8.5-4.9V7.1L12 2.2Z"
        fill="currentColor"
      />
      <circle
        cx="11.1"
        cy="11.1"
        r="3.25"
        className="stroke-background dark:stroke-secondary"
        strokeWidth="1.85"
      />
      <path
        d="m13.6 13.6 3 3"
        className="stroke-background dark:stroke-secondary"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SnowflakeVectorIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn("h-6 w-6 text-sky-500 dark:text-sky-400", className)}
    >
      <path
        d="M12 2.75v18.5M4 7.38l16 9.24M20 7.38l-16 9.24"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
      />
      <path
        d="m9.5 5 2.5 2.1L14.5 5M9.5 19l2.5-2.1L14.5 19M4.6 10.6l3-.5.5-3M19.4 13.4l-3 .5-.5 3M15.9 7.1l.5 3 3 .5M8.1 16.9l-.5-3-3-.5"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AzureSqlVectorIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn("h-6 w-6 text-blue-600 dark:text-blue-400", className)}
    >
      <ellipse cx="12" cy="6" rx="4.75" ry="2.25" fill="currentColor" />
      <path
        d="M7.25 8.1v9.8c0 1.25 2.13 2.25 4.75 2.25s4.75-1 4.75-2.25V8.1c-1.1.98-2.85 1.5-4.75 1.5s-3.65-.52-4.75-1.5Z"
        fill="currentColor"
      />
      <path
        d="M3.9 8.1 5.6 6.8v10.4L3.9 15.9V8.1Zm16.2 0-1.7-1.3v10.4l1.7-1.3V8.1Z"
        fill="currentColor"
        className="opacity-70"
      />
    </svg>
  );
}

function HubCoreMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn("h-6 w-6", className)}
    >
      <path
        d="M7.5 4.2h6.8l5.5 5.5v7.8a2.3 2.3 0 0 1-2.3 2.3h-10a2.3 2.3 0 0 1-2.3-2.3V6.5a2.3 2.3 0 0 1 2.3-2.3Z"
        fill="currentColor"
      />
      <path
        d="m9.4 15.2 5.2-5.2"
        className="stroke-primary"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

const DEFAULT_CONNECTORS: DataConnectorItem[] = [
  {
    id: "oracle",
    name: "Oracle",
    status: "Ready",
    latencyMs: 24,
    side: "left",
    slot: "top",
    icon: OracleVectorIcon,
  },
  {
    id: "postgres",
    name: "PostgreSQL",
    status: "Ready",
    latencyMs: 14,
    side: "left",
    slot: "middle",
    icon: PostgresVectorIcon,
  },
  {
    id: "mysql",
    name: "MySQL",
    status: "Synced",
    latencyMs: 19,
    side: "left",
    slot: "bottom",
    icon: MySqlVectorIcon,
  },
  {
    id: "bigquery",
    name: "BigQuery",
    status: "Streaming",
    latencyMs: 22,
    side: "right",
    slot: "top",
    icon: BigQueryVectorIcon,
  },
  {
    id: "azure-sql",
    name: "Azure SQL",
    status: "Synced",
    latencyMs: 21,
    side: "right",
    slot: "middle",
    icon: AzureSqlVectorIcon,
  },
  {
    id: "snowflake",
    name: "Snowflake",
    status: "Ready",
    latencyMs: 18,
    side: "right",
    slot: "bottom",
    icon: SnowflakeVectorIcon,
  },
];

interface CircuitSlotGeometry {
  leftPercent: string;
  topPercent: string;
  pathD: string;
  length: number;
}

const CIRCUIT_GEOMETRY: Record<string, CircuitSlotGeometry> = {
  "left-top": {
    leftPercent: "21.6%",
    topPercent: "40%",
    pathD: "M 500 405 L 422 405 L 342 325 L 342 276 L 282 216 L 216 216",
    length: 391,
  },
  "left-middle": {
    leftPercent: "10.4%",
    topPercent: "53.33%",
    pathD: "M 500 441 L 184 441 L 104 361 L 104 288",
    length: 502,
  },
  "left-bottom": {
    leftPercent: "21.6%",
    topPercent: "66.67%",
    pathD: "M 500 423 L 318 423 L 255 360 L 216 360",
    length: 310,
  },
  "right-top": {
    leftPercent: "78.4%",
    topPercent: "40%",
    pathD: "M 500 405 L 578 405 L 658 325 L 658 276 L 718 216 L 784 216",
    length: 391,
  },
  "right-middle": {
    leftPercent: "89.6%",
    topPercent: "53.33%",
    pathD: "M 500 441 L 816 441 L 896 361 L 896 288",
    length: 502,
  },
  "right-bottom": {
    leftPercent: "78.4%",
    topPercent: "66.67%",
    pathD: "M 500 423 L 682 423 L 745 360 L 784 360",
    length: 310,
  },
};

const AMBIENT_CIRCUIT_TRACES = [
  "M 286 0 L 372 86 L 628 86 L 714 0",
  "M 216 216 L 160 160 L 160 100 L 60 0",
  "M 784 216 L 840 160 L 840 100 L 940 0",
  "M 104 288 L 54 238 L 54 148 L 0 94",
  "M 896 288 L 946 238 L 946 148 L 1000 94",
  "M 104 361 L 46 419 L 0 419",
  "M 896 361 L 954 419 L 1000 419",
  "M 184 441 L 85 540",
  "M 816 441 L 915 540",
  "M 484 445 L 484 474 L 418 540",
  "M 516 445 L 516 474 L 582 540",
];

const CIRCUIT_JUNCTION_DOTS = [
  { x: 372, y: 86 },
  { x: 628, y: 86 },
  { x: 160, y: 100 },
  { x: 840, y: 100 },
  { x: 54, y: 148 },
  { x: 946, y: 148 },
  { x: 46, y: 419 },
  { x: 954, y: 419 },
  { x: 484, y: 474 },
  { x: 516, y: 474 },
];

/**
 * Elevated data connector card with symmetrical circuit paths and interactive database nodes.
 */
export function DataConnectorShowcase({
  badge = "Data sync",
  badgeIcon,
  title = "Connect your data",
  description = "Query live tables across databases and data warehouses without ETL delays.",
  ctaLabel = "Get started today",
  ctaHref = TWENTY_FIRST_REFERRAL_URL,
  hubHref = TWENTY_FIRST_REFERRAL_URL,
  connectors = DEFAULT_CONNECTORS,
  defaultActiveId = null,
  showStatusPill = true,
  animatePulse = true,
  className,
  onCtaClick,
  onHubClick,
  onSelectConnector,
}: DataConnectorShowcaseProps) {
  const headingId = React.useId();
  const [selectedId, setSelectedId] = React.useState<string | null>(defaultActiveId);
  const [hoveredId, setHoveredId] = React.useState<string | null>(null);

  React.useEffect(() => {
    setSelectedId(defaultActiveId);
  }, [defaultActiveId]);

  const activeId = hoveredId ?? selectedId;
  const activeConnector = React.useMemo(
    () => connectors.find((item) => item.id === activeId) ?? null,
    [connectors, activeId]
  );

  const handleToggleConnector = (item: DataConnectorItem) => {
    const nextId = selectedId === item.id ? null : item.id;
    setSelectedId(nextId);
    onSelectConnector?.(nextId ? item : null);
  };

  const renderNodeButton = (item: DataConnectorItem, compact = false) => {
    const isSelected = selectedId === item.id;
    const isActive = activeId === item.id;

    return (
      <button
        key={item.id}
        type="button"
        aria-pressed={isSelected}
        aria-label={`${item.name} connector, ${item.status}, ${item.latencyMs} ms`}
        onClick={() => handleToggleConnector(item)}
        onMouseEnter={() => setHoveredId(item.id)}
        onMouseLeave={() => setHoveredId(null)}
        onFocus={() => setHoveredId(item.id)}
        onBlur={() => setHoveredId(null)}
        className={cn(
          "group relative inline-flex items-center justify-center rounded-full border bg-background dark:bg-secondary/90 shadow-sm transition-[transform,border-color,box-shadow] duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background cursor-pointer",
          compact ? "h-12 w-12" : "h-12 w-12 -translate-x-1/2 -translate-y-1/2",
          isActive
            ? "border-primary/60 shadow-md ring-4 ring-primary/10"
            : "border-border hover:border-foreground/30 hover:shadow-md"
        )}
      >
        {renderIcon(item.icon, "h-6 w-6")}
      </button>
    );
  };

  const renderStatusPill = () => (
    <div aria-live="polite" className="h-8 flex items-center justify-center">
      <AnimatePresence mode="wait">
        {showStatusPill && activeConnector ? (
          <motion.div
            key={activeConnector.id}
            initial={{ opacity: 0, y: 4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.97 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="inline-flex items-center gap-2 rounded-full border border-border bg-background/95 px-3 py-1 text-xs font-medium text-foreground shadow-sm"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            <span>{activeConnector.name}</span>
            <span className="text-muted-foreground" aria-hidden="true">
              ·
            </span>
            <span className="text-muted-foreground">{activeConnector.status}</span>
            <span className="text-muted-foreground" aria-hidden="true">
              ·
            </span>
            <span className="tabular-nums text-muted-foreground">
              {activeConnector.latencyMs} ms
            </span>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );

  const isExternalHref = (href?: string) => Boolean(href && href.startsWith("http"));

  const renderHubButton = (sizeClassName = "h-12 w-12 lg:h-14 lg:w-14") => (
    <a
      href={hubHref}
      target={isExternalHref(hubHref) ? "_blank" : undefined}
      rel={isExternalHref(hubHref) ? "noopener noreferrer" : undefined}
      aria-label="Workspace sync hub"
      onClick={(e) => {
        if (onHubClick) {
          e.preventDefault();
          onHubClick();
        }
      }}
      className={cn(
        "relative z-10 inline-flex items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-md border border-primary/20 transition-[transform,background-color,box-shadow] duration-150 hover:bg-primary/90 hover:shadow-lg active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        sizeClassName
      )}
    >
      <HubCoreMark className="h-6 w-6" />
    </a>
  );

  const renderHeaderContent = () => (
    <>
      {badge && (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/90 px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm">
          {badgeIcon ?? <Database className="h-3.5 w-3.5 stroke-[1.75]" aria-hidden="true" />}
          <span>{badge}</span>
        </span>
      )}

      <h2
        id={headingId}
        className="mt-2.5 lg:mt-3.5 text-3xl sm:text-4xl font-semibold tracking-tight text-foreground leading-[1.15]"
      >
        {title}
      </h2>

      {description && (
        <p className="mt-2.5 lg:mt-3 max-w-sm text-sm sm:text-[15px] text-muted-foreground leading-relaxed">
          {description}
        </p>
      )}

      {ctaLabel && (
        <a
          href={ctaHref}
          target={isExternalHref(ctaHref) ? "_blank" : undefined}
          rel={isExternalHref(ctaHref) ? "noopener noreferrer" : undefined}
          onClick={(e) => {
            if (onCtaClick) {
              e.preventDefault();
              onCtaClick();
            }
          }}
          className="mt-4 lg:mt-5 inline-flex items-center justify-center rounded-lg bg-primary px-5 py-2.5 text-xs sm:text-sm font-medium text-primary-foreground shadow-sm transition-colors duration-150 hover:bg-primary/90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {ctaLabel}
        </a>
      )}
    </>
  );

  return (
    <MotionConfig reducedMotion="user">
      <section aria-labelledby={headingId} className={cn("w-full max-w-5xl mx-auto", className)}>
        <div className="relative overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-sm">
          <div className="hidden md:block relative w-full aspect-[1000/540]">
            <svg
              viewBox="0 0 1000 540"
              fill="none"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              <g className="stroke-border opacity-60" strokeWidth="1.25">
                {AMBIENT_CIRCUIT_TRACES.map((pathD, index) => (
                  <path key={index} d={pathD} strokeLinecap="round" strokeLinejoin="round" />
                ))}
              </g>

              <g className="fill-border opacity-75">
                {CIRCUIT_JUNCTION_DOTS.map((dot, index) => (
                  <circle key={index} cx={dot.x} cy={dot.y} r="2.25" />
                ))}
              </g>

              {connectors.map((item) => {
                const geom = CIRCUIT_GEOMETRY[`${item.side}-${item.slot}`];
                if (!geom) return null;
                const isActive = activeId === item.id;
                const pulseDash = 36;
                const pulseGap = geom.length;

                return (
                  <g key={item.id}>
                    <path
                      d={geom.pathD}
                      strokeWidth={isActive ? 1.75 : 1.25}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className={cn(
                        "transition-[stroke,opacity] duration-200",
                        isActive ? "stroke-primary opacity-75" : "stroke-border opacity-75"
                      )}
                    />
                    {isActive && animatePulse && (
                      <motion.path
                        d={geom.pathD}
                        strokeWidth={2.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeDasharray={`${pulseDash} ${pulseGap}`}
                        initial={{ strokeDashoffset: geom.length + pulseDash }}
                        animate={{ strokeDashoffset: 0 }}
                        transition={{
                          duration: 1.4,
                          repeat: Infinity,
                          ease: "linear",
                        }}
                        className="stroke-primary"
                      />
                    )}
                  </g>
                );
              })}
            </svg>

            {connectors.map((item) => {
              const geom = CIRCUIT_GEOMETRY[`${item.side}-${item.slot}`];
              if (!geom) return null;
              return (
                <div
                  key={item.id}
                  style={{ left: geom.leftPercent, top: geom.topPercent }}
                  className="absolute z-20"
                >
                  {renderNodeButton(item)}
                </div>
              );
            })}

            <div className="relative z-10 flex flex-col items-center px-8 pt-[5%] lg:pt-[6.5%] text-center">
              {renderHeaderContent()}
            </div>

            <div className="absolute left-1/2 top-[68.5%] z-20 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
              {renderStatusPill()}
            </div>

            <div className="absolute left-1/2 top-[78.33%] z-20 -translate-x-1/2 -translate-y-1/2">
              {renderHubButton()}
            </div>
          </div>

          <div className="md:hidden relative flex flex-col items-center px-5 py-10 text-center">
            {renderHeaderContent()}

            <div className="mt-8 grid grid-cols-3 gap-4">
              {connectors.map((item) => (
                <div key={item.id} className="flex flex-col items-center gap-1.5">
                  {renderNodeButton(item, true)}
                  <span className="text-[11px] font-medium text-muted-foreground">
                    {item.name}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-5 flex flex-col items-center gap-3">
              {renderStatusPill()}
              {renderHubButton("h-12 w-12")}
            </div>
          </div>
        </div>
      </section>
    </MotionConfig>
  );
}

export default DataConnectorShowcase;
