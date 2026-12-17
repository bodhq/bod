import { i18n as moduleI18n } from "@bod/core";
import { loadRemote } from "@module-federation/enhanced/runtime";
import { createContext, type ReactNode, useContext } from "react";

import "../i18n";

type OverviewApis = {
  school: typeof import("@bod/school");
  timetable: typeof import("@bod/timetable");
  classbook: typeof import("@bod/classbook");
};

type AvailableApis = { [K in keyof OverviewApis]: OverviewApis[K] | null };
export const overviewModuleIds = ["school", "timetable", "classbook"] as const;
const OverviewApiContext = createContext<AvailableApis | null>(null);

export async function loadOverviewApis(installed: readonly string[]): Promise<AvailableApis> {
  const load = <K extends keyof OverviewApis>(id: K) =>
    installed.includes(id) ? loadRemote<OverviewApis[K]>(`${id}/public`) : null;
  const [school, timetable, classbook] = await Promise.all([
    load("school"),
    load("timetable"),
    load("classbook"),
  ]);
  if (
    (installed.includes("school") && !school) ||
    (installed.includes("timetable") && !timetable) ||
    (installed.includes("classbook") && !classbook)
  )
    throw new Error(moduleI18n.t("application:copy.overviewUnavailable"));
  return { school, timetable, classbook };
}

export function OverviewApiProvider({
  value,
  children,
}: {
  value: AvailableApis;
  children: ReactNode;
}) {
  return <OverviewApiContext.Provider value={value}>{children}</OverviewApiContext.Provider>;
}

export function useOverviewApis() {
  const apis = useContext(OverviewApiContext);
  if (!apis) throw new Error("OverviewApiProvider is required.");
  return apis;
}
