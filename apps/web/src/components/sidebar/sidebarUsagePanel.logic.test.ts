import { ProviderDriverKind, type ServerProviderUsageWindow } from "@t3tools/contracts";
import type { LimitAccount } from "@t3tools/shared/usageLimits";
import { describe, expect, it } from "vite-plus/test";

import { sidebarUsageRows } from "./sidebarUsagePanel.logic";

const NOW = Date.parse("2026-12-11T12:00:00.000Z");

function account(
  key: string,
  windows: readonly ServerProviderUsageWindow[],
  extra: Partial<LimitAccount> = {},
): LimitAccount {
  return {
    key,
    driver: ProviderDriverKind.make("claudeAgent"),
    displayName: null,
    email: undefined,
    plan: undefined,
    accentColor: undefined,
    environments: [],
    sourceLabel: null,
    redeem: null,
    limits: { checkedAt: "2026-12-11T11:59:00.000Z", windows },
    ...extra,
  };
}

const session: ServerProviderUsageWindow = {
  id: "session",
  kind: "session",
  label: "5-hour",
  usedPercent: 13,
  // Two of five hours left: 40% of the window remains.
  resetsAt: "2026-12-11T14:00:00.000Z",
  windowDurationMins: 300,
};

const weekly: ServerProviderUsageWindow = {
  id: "weekly",
  kind: "weekly",
  label: "Weekly",
  usedPercent: 44,
};

describe("sidebarUsageRows", () => {
  it("shows each account's tightest window, as remaining by default", () => {
    const rows = sidebarUsageRows(
      [account("a", [session, weekly], { email: "me@example.com" })],
      NOW,
      false,
    );
    expect(rows).toEqual([
      {
        key: "a",
        driver: "claudeAgent",
        accentColor: undefined,
        account: "me@example.com",
        windowLabel: "Weekly",
        percent: 56,
        paceMarkPercent: null,
      },
    ]);
  });

  it("flips the bar and pace mark when showing usage consumed", () => {
    const [remaining] = sidebarUsageRows([account("a", [session])], NOW, false);
    const [used] = sidebarUsageRows([account("a", [session])], NOW, true);
    expect([remaining?.percent, remaining?.paceMarkPercent]).toEqual([87, 40]);
    expect([used?.percent, used?.paceMarkPercent]).toEqual([13, 60]);
  });

  it("leaves out accounts that report no windows", () => {
    expect(sidebarUsageRows([account("a", [])], NOW, false)).toEqual([]);
  });
});
