import type { ServerProvider, ServerProviderUsageWindow } from "@t3tools/contracts";
import {
  type LimitAccount,
  paceRemainingPercent,
  remainingPercent,
  usageLimitDisplayPercent,
} from "@t3tools/shared/usageLimits";

export interface SidebarUsageRow {
  readonly key: string;
  readonly driver: ServerProvider["driver"];
  readonly accentColor: string | undefined;
  readonly account: string | null;
  readonly windowLabel: string;
  /** Bar fill and the number beside it: used or remaining, per the "Show usage consumed" setting. */
  readonly percent: number;
  /** Where even spending would sit on the same scale, or null when the window has no known length. */
  readonly paceMarkPercent: number | null;
}

/** The window with the least left is the one that stops work first. Ties keep provider order. */
function tightestWindow(
  windows: readonly ServerProviderUsageWindow[],
): ServerProviderUsageWindow | null {
  let tightest: ServerProviderUsageWindow | null = null;
  for (const window of windows) {
    if (tightest === null || remainingPercent(window) < remainingPercent(tightest)) {
      tightest = window;
    }
  }
  return tightest;
}

export function sidebarUsageRows(
  accounts: readonly LimitAccount[],
  now: number,
  showUsed: boolean,
): readonly SidebarUsageRow[] {
  return accounts.flatMap((account) => {
    const window = tightestWindow(account.limits.windows);
    if (window === null) return [];
    const pace = paceRemainingPercent(window, now);
    return [
      {
        key: account.key,
        driver: account.driver,
        accentColor: account.accentColor,
        account: account.displayName ?? account.email ?? null,
        windowLabel: window.label,
        percent: usageLimitDisplayPercent(remainingPercent(window), showUsed),
        paceMarkPercent: pace === null ? null : usageLimitDisplayPercent(pace, showUsed),
      },
    ];
  });
}
