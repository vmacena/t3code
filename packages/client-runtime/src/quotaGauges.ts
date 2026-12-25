import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { UsageLimitSourceSnapshots } from "@t3tools/contracts/providerUsageLimits";
import type { ServerProvider } from "@t3tools/contracts/server";
import {
  collectLimitAccounts,
  collectLimitPools,
  displayLimitWindows,
  type LimitPool,
  type LimitPoolWindow,
} from "@t3tools/shared/usageLimits";

// collectLimitAccounts keys its input by environment; gauges read one, so any id serves.
const GAUGES_ENVIRONMENT = EnvironmentId.make("quota-gauges");

export interface QuotaGauge {
  readonly driver: LimitPool["driver"];
  readonly primary: LimitPoolWindow;
  /** The weekly allowance behind a session. Null when the primary window is not a session. */
  readonly weekly: LimitPoolWindow | null;
  readonly windows: readonly LimitPoolWindow[];
}

/** One gauge per provider that reports limits, pooling the accounts signed in to it. */
export function collectQuotaGauges(
  providers: readonly ServerProvider[],
  sources: UsageLimitSourceSnapshots,
  now: number,
): readonly QuotaGauge[] {
  const accounts = collectLimitAccounts(
    new Map([
      [
        GAUGES_ENVIRONMENT,
        {
          entry: { target: { label: "" } },
          serverConfig: { providers, usageLimitSources: sources },
        },
      ],
    ]),
  );
  return collectLimitPools(accounts, now).flatMap((pool) => {
    const windows = displayLimitWindows(pool);
    const session = windows.find((window) => window.kind === "session");
    const primary =
      session ??
      windows.find((window) => window.kind === "weekly" && isGeneral(pool.driver, window)) ??
      windows[0];
    if (!primary) return [];
    const weekly = session
      ? windows.find(
          (window) =>
            window.kind === "weekly" &&
            isGeneral(pool.driver, window) &&
            sameAllowance(pool.driver, session, window),
        )
      : undefined;
    return [{ driver: pool.driver, primary, weekly: weekly ?? null, windows }];
  });
}

// Claude also reports weekly windows for single models, such as seven_day_opus.
function isGeneral(driver: LimitPool["driver"], window: LimitPoolWindow): boolean {
  return driver !== "claudeAgent" || window.id === "seven_day";
}

// Antigravity meters Gemini and Claude/GPT apart, as in gemini-5h and 3p-weekly.
function sameAllowance(
  driver: LimitPool["driver"],
  session: LimitPoolWindow,
  weekly: LimitPoolWindow,
): boolean {
  const family = (id: string) => id.slice(0, id.lastIndexOf("-"));
  return driver !== "antigravity" || family(session.id) === family(weekly.id);
}
