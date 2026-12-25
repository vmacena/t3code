import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProviderUsageWindow } from "@t3tools/contracts/providerUsageLimits";
import type { ServerProvider } from "@t3tools/contracts/server";
import { describe, expect, it } from "vite-plus/test";

import { collectQuotaGauges } from "./quotaGauges.ts";

const now = Date.parse("2026-12-25T12:00:00.000Z");
const checkedAt = "2026-12-25T11:59:00.000Z";

type Kind = ServerProviderUsageWindow["kind"];

function provider(
  driver: string,
  windows: ReadonlyArray<readonly [id: string, kind: Kind, usedPercent: number]>,
  overrides: Partial<ServerProvider> = {},
): ServerProvider {
  return {
    instanceId: ProviderInstanceId.make(driver),
    driver: ProviderDriverKind.make(driver),
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt,
    models: [],
    slashCommands: [],
    skills: [],
    usageLimits: {
      checkedAt,
      windows: windows.map(([id, kind, usedPercent]) => ({ id, kind, label: id, usedPercent })),
    },
    ...overrides,
  };
}

const shown = (...providers: ServerProvider[]) =>
  collectQuotaGauges(providers, [], now).map(({ driver, primary, weekly }) => [
    driver,
    primary.id,
    primary.remainingPercent,
    weekly?.id ?? null,
    weekly?.remainingPercent ?? null,
  ]);

describe("collectQuotaGauges", () => {
  it("shows the session and weekly allowance of every enabled provider that reports one", () => {
    expect(
      shown(
        provider("claudeAgent", [
          ["five_hour", "session", 53],
          ["seven_day_opus", "weekly", 90],
          ["seven_day", "weekly", 13],
        ]),
        provider("antigravity", [
          ["3p-5h", "session", 80],
          ["3p-weekly", "weekly", 70],
          ["gemini-5h", "session", 0],
          ["gemini-weekly", "weekly", 0],
        ]),
        provider("cursor", [["totalPercentUsed", "monthly", 40]]),
        provider("codex", [["primary", "session", 10]], { enabled: false }),
        provider("kiro", []),
      ),
    ).toEqual([
      ["claudeAgent", "five_hour", 47, "seven_day", 87],
      ["antigravity", "gemini-5h", 100, "gemini-weekly", 100],
      ["cursor", "totalPercentUsed", 60, null, null],
    ]);
  });

  it("never pairs a session with a weekly allowance that covers something else", () => {
    expect(
      shown(
        provider("claudeAgent", [
          ["five_hour", "session", 20],
          ["seven_day_opus", "weekly", 90],
        ]),
        provider("antigravity", [
          ["gemini-5h", "session", 30],
          ["3p-weekly", "weekly", 70],
        ]),
      ),
    ).toEqual([
      ["claudeAgent", "five_hour", 80, null, null],
      ["antigravity", "gemini-5h", 70, null, null],
    ]);
  });

  it("leads with the weekly allowance on a plan without a session", () => {
    expect(shown(provider("codex", [["primary", "weekly", 84]]))).toEqual([
      ["codex", "weekly", 16, null, null],
    ]);
  });
});
