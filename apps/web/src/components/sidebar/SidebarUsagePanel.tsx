import { useAtomValue } from "@effect/atom-react";
import { minuteTick } from "@t3tools/client-runtime/clock";
import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import { usageSummaryInput } from "@t3tools/client-runtime/state/usage";
import { collectLimitAccounts } from "@t3tools/shared/usageLimits";
import { formatTokens, makeWindow } from "@t3tools/shared/usageFormat";
import { useNavigate } from "@tanstack/react-router";
import { useGT, useLocale } from "gt-react";
import { memo, useEffect, useState, useSyncExternalStore } from "react";

import { useClientSettings } from "../../hooks/useSettings";
import { useStableCallback } from "../../hooks/useStableCallback";
import { useSidebarUsagePanel } from "../../hooks/useSidebarUsagePanel";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { environmentPresentations } from "../../state/presentation";
import { serverEnvironment } from "../../state/server";
import { useUsage } from "../../state/usage";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { providerClients } from "../settings/providerDriverMeta";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { useSidebarMobile } from "../ui/sidebar";
import { barColor, usePaceMark } from "../usage/UsageLimits";
import { sidebarUsageRows, type SidebarUsageRow } from "./sidebarUsagePanel.logic";

// Revalidate without forcing a rescan: the server may answer from a scan under a minute old.
const TOKENS_REFRESH_MS = 10 * 60_000;

function useNowMinuteMs(): number {
  const minute = useSyncExternalStore(minuteTick.subscribe, minuteTick.getSnapshot);
  return Date.parse(`${minute}:00Z`);
}

/** Today's usage window, kept as one object per day: `useUsage` compares windows by identity. */
function useTodayWindow(now: number) {
  const today = makeWindow(1, new Date(now));
  const [window, setWindow] = useState(today);
  if (window.untilDay !== today.untilDay || window.timeZone !== today.timeZone) {
    setWindow(today);
    return today;
  }
  return window;
}

function TokensToday({ now }: { readonly now: number }) {
  const gt = useGT();
  const locale = useLocale();
  const window = useTodayWindow(now);
  const usage = useUsage(window);
  const readableIds = usage.environments
    .filter((environment) => environment.canReadDiagnostics)
    .map((environment) => environment.environmentId);
  const revalidate = useStableCallback(() => {
    for (const environmentId of readableIds) {
      appAtomRegistry.refresh(
        serverEnvironment.usageSummary({
          environmentId,
          input: usageSummaryInput(
            window,
            appAtomRegistry.get(serverEnvironment.usageModelFilterAtom(environmentId)),
          ),
        }),
      );
    }
  });
  const canRead = readableIds.length > 0;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the panel never remounts, so it asks the server for a fresh total on a timer
  useEffect(() => {
    if (!canRead) return;
    const timer = setInterval(revalidate, TOKENS_REFRESH_MS);
    return () => clearInterval(timer);
  }, [canRead, revalidate]);

  const shown = usage.shown;
  if (shown === null || shown.environments.every((environment) => environment.summary === null)) {
    return null;
  }
  // Before usage access is granted the server answers with nothing read; zero would be a false total.
  const awaitingAccess = shown.environments.some(
    (environment) => (environment.summary?.accessRequests?.length ?? 0) > 0,
  );
  if (awaitingAccess && shown.merged.totalTokens === 0) return null;
  return (
    <p className="mb-1 text-center text-xs text-sidebar-muted-foreground tabular-nums">
      {gt`${{ tokens: formatTokens(shown.merged.totalTokens, locale) }} tokens today`}
    </p>
  );
}

function UsageRowBar({ row }: { readonly row: SidebarUsageRow }) {
  const color = normalizeProviderAccentColor(row.accentColor) ?? barColor(row.driver);
  const [barRef, paceMark] = usePaceMark(row.paceMarkPercent);
  return (
    <div ref={barRef} className="relative h-4 min-w-0 flex-1">
      <div className="absolute inset-0" style={paceMark?.gap}>
        <div className="absolute inset-x-0 inset-y-1 rounded-full bg-muted" />
        {row.percent > 0 ? (
          <div
            className="absolute inset-y-1 left-0 rounded-full"
            style={{
              width: `${row.percent}%`,
              backgroundColor: `color-mix(in oklab, ${color} 60%, transparent)`,
            }}
          />
        ) : null}
      </div>
      {paceMark ? (
        <span
          aria-hidden
          className="absolute inset-y-0 w-0.5 -translate-x-1/2 rounded-full bg-foreground/70"
          style={paceMark.tick}
        />
      ) : null}
    </div>
  );
}

function UsageRow({
  row,
  showUsed,
}: {
  readonly row: SidebarUsageRow;
  readonly showUsed: boolean;
}) {
  const gt = useGT();
  const provider = providerClients.get(row.driver)?.label ?? String(row.driver);
  const name =
    row.account && row.account.toLowerCase() !== provider.toLowerCase()
      ? `${provider} · ${row.account}`
      : provider;
  const label = showUsed
    ? gt`${{ name }}, ${{ window: row.windowLabel }}: ${{ percent: row.percent }}% used`
    : gt`${{ name }}, ${{ window: row.windowLabel }}: ${{ percent: row.percent }}% left`;
  return (
    <SharedTooltipTrigger
      render={<li className="flex items-center gap-2.5" aria-label={label} />}
      label={label}
    >
      <ProviderInstanceIcon
        driverKind={row.driver}
        displayName={provider}
        accentColor={row.accentColor}
        size="compact"
      />
      <UsageRowBar row={row} />
      <span className="w-8 shrink-0 text-right text-xs text-sidebar-muted-foreground tabular-nums">
        {row.percent}%
      </span>
    </SharedTooltipTrigger>
  );
}

const SidebarUsagePanelBody = memo(function SidebarUsagePanelBody() {
  const gt = useGT();
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const now = useNowMinuteMs();
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  const rows = sidebarUsageRows(collectLimitAccounts(presentations), now, showUsed);
  return (
    <button
      type="button"
      aria-label={gt`Open usage`}
      onClick={() => {
        if (isMobile) setOpenMobile(false);
        void navigate({ to: "/usage" });
      }}
      className="flex w-full cursor-pointer flex-col gap-2 rounded-lg px-2 py-3 text-left outline-hidden ring-ring hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset empty:hidden"
    >
      <TokensToday now={now} />
      {rows.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <UsageRow key={row.key} row={row} showUsed={showUsed} />
          ))}
        </ul>
      ) : null}
    </button>
  );
});

export function SidebarUsagePanel() {
  const [visible] = useSidebarUsagePanel();
  return visible ? <SidebarUsagePanelBody /> : null;
}
