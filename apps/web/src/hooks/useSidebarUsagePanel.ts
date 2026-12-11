import * as Schema from "effect/Schema";
import { useLocalStorage } from "./useLocalStorage";

export function useSidebarUsagePanel() {
  return useLocalStorage("t3code.sidebarUsagePanel", true, Schema.Boolean);
}
