import { useAtomValue } from "@effect/atom-react";
import { collectQuotaGauges, type QuotaGauge } from "@t3tools/client-runtime/quota-gauges";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { UsageLimitSourceSnapshots } from "@t3tools/contracts/providerUsageLimits";
import { type LimitPoolWindow, usageLimitDisplayPercent } from "@t3tools/shared/usageLimits";
import { formatResetsIn, limitsNotice } from "@t3tools/shared/usageLimitsCopy";
import { Link } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";
import { ChevronRightIcon } from "lucide-react";
import { useRef, type RefObject } from "react";

import { useNowMinute } from "../../hooks/useNowMinute";
import { useClientSettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { EMPTY_SERVER_PROVIDERS, serverEnvironment } from "../../state/server";
import { providerClients } from "../settings/providerDriverMeta";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { ProviderInstanceIcon, providerLogoColor } from "./ProviderInstanceIcon";
import { ThreadDetailsSection } from "./ThreadDetailsSection";
import { limitTone, limitValueColor, openUsageLimits } from "./ThreadDetailsUsage";
import { nextPoolReset } from "./ThreadDetailsUsage.logic";

/** What is left of every provider's subscription, whichever one the thread uses. */
export function ThreadDetailsQuotas({
  environmentId,
  sources,
}: {
  readonly environmentId: EnvironmentId;
  readonly sources: UsageLimitSourceSnapshots;
}) {
  const gt = useGT();
  const m = useMessages();
  const providers =
    useAtomValue(serverEnvironment.providersValueAtom(environmentId)) ?? EMPTY_SERVER_PROVIDERS;
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const now = Date.parse(`${useNowMinute()}:00Z`);
  const gaugesRef = useRef<HTMLDivElement>(null);
  const gauges = collectQuotaGauges(providers, sources, now);
  const blocked = providers.find(
    (provider) => provider.enabled && provider.usageLimits?.needsUsageAccess,
  );
  if (gauges.length === 0 && !blocked) return null;

  return (
    <ThreadDetailsSection
      headingId="thread-details-quotas-heading"
      title={gt({ context: "thread details item: subscription quotas of every provider" })`Quotas`}
      actions={
        <Link
          to="/usage"
          onClick={openUsageLimits}
          className="flex items-center gap-0.5 rounded-sm text-2xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          {gt({ context: "link to the usage limits page" })`View all`}
          <ChevronRightIcon aria-hidden className="size-3 rtl:rotate-180" />
        </Link>
      }
    >
      <div
        ref={gaugesRef}
        className="grid grid-cols-[repeat(auto-fit,minmax(4.5rem,1fr))] gap-x-1 gap-y-2 text-xs"
      >
        {gauges.map((gauge) => (
          <Gauge
            key={gauge.driver}
            anchor={gaugesRef}
            gauge={gauge}
            name={
              providers.find((provider) => provider.driver === gauge.driver)?.displayName?.trim() ||
              (providerClients.get(gauge.driver)?.label ?? gauge.driver)
            }
            now={now}
            showUsed={showUsed}
          />
        ))}
        {gauges.length === 0 && blocked?.usageLimits ? (
          <p className="px-2.5 text-muted-foreground">{limitsNotice(blocked.usageLimits, m)}</p>
        ) : null}
      </div>
    </ThreadDetailsSection>
  );
}

function Gauge({
  anchor,
  gauge: { driver, primary, weekly, windows },
  name,
  now,
  showUsed,
}: {
  readonly anchor: RefObject<HTMLDivElement | null>;
  readonly gauge: QuotaGauge;
  readonly name: string;
  readonly now: number;
  readonly showUsed: boolean;
}) {
  const gt = useGT();
  const m = useMessages();
  const percent = (window: LimitPoolWindow) =>
    usageLimitDisplayPercent(window.remainingPercent, showUsed);
  const resetOf = (window: LimitPoolWindow) => {
    const next = nextPoolReset(window, now);
    return next && formatResetsIn(next.member.window, now, m);
  };
  const reset = resetOf(primary);
  const details = windows.map((window) => {
    const value = showUsed
      ? gt`${{ label: window.label }}: ${{ used: percent(window) }}% used`
      : gt`${{ label: window.label }}: ${{ left: percent(window) }}% left`;
    const resets = resetOf(window);
    return { id: `${window.kind}:${window.id}`, text: resets ? `${value} · ${resets}` : value };
  });
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            to="/usage"
            onClick={openUsageLimits}
            aria-label={[name, ...details.map((detail) => detail.text)].join(". ")}
            className="flex min-w-0 flex-col items-center gap-1 rounded-md px-1 py-1.5 text-center outline-none hover:bg-black/[0.035] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-popup-open:bg-black/[0.035] dark:hover:bg-white/[0.08] dark:data-popup-open:bg-white/[0.08]"
          />
        }
      >
        <ProviderInstanceIcon driverKind={driver} displayName={name} iconClassName="size-4" />
        <span aria-hidden className="flex h-9 items-stretch gap-1">
          <Bar driver={driver} window={primary} fill={percent(primary)} className="w-6" />
          {weekly ? (
            <Bar driver={driver} window={weekly} fill={percent(weekly)} className="w-1" />
          ) : null}
        </span>
        <span
          className={cn(
            "font-semibold tabular-nums",
            limitValueColor(limitTone(primary.remainingPercent, false)),
          )}
        >
          {percent(primary)}%
        </span>
        <span className="flex flex-col text-2xs leading-tight text-muted-foreground tabular-nums">
          {reset ? <span className="text-balance">{reset}</span> : null}
          {weekly ? (
            <span
              className={cn(
                limitTone(weekly.remainingPercent, false) &&
                  limitValueColor(limitTone(weekly.remainingPercent, false)),
              )}
            >
              {gt({
                context: "share of the weekly allowance, under a small gauge",
              })`week ${{ percent: percent(weekly) }}%`}
            </span>
          ) : null}
        </span>
      </TooltipTrigger>
      <TooltipPopup anchor={anchor} side="left" sideOffset={16} describesTrigger={false}>
        <div className="flex flex-col gap-0.5 text-muted-foreground">
          <span className="text-foreground">{name}</span>
          {details.map((detail) => (
            <span key={detail.id}>{detail.text}</span>
          ))}
          <span>{gt`Open usage`}</span>
        </div>
      </TooltipPopup>
    </Tooltip>
  );
}

function Bar({
  driver,
  window,
  fill,
  className,
}: {
  readonly driver: QuotaGauge["driver"];
  readonly window: LimitPoolWindow;
  readonly fill: number;
  readonly className: string;
}) {
  const tone = limitTone(window.remainingPercent, false);
  // Codex's logo is black or white by theme, which would read as an empty or neutral bar.
  const brand = driver === "codex" ? "#4b9b7d" : providerLogoColor(driver);
  return (
    <span
      className={cn(
        "flex flex-col justify-end overflow-hidden rounded-xs bg-foreground/10 forced-colors:outline",
        className,
      )}
    >
      <span
        className={cn(
          "forced-colors:bg-[Highlight]",
          tone === "error" ? "bg-error" : tone === "warning" ? "bg-warning" : "bg-foreground/70",
        )}
        style={{
          height: `${fill}%`,
          ...(tone === null && brand ? { backgroundColor: brand } : {}),
        }}
      />
    </span>
  );
}
