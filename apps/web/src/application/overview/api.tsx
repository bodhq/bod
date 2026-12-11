import { i18n as moduleI18n } from "@bod/core";
import { loadRemote } from "@module-federation/enhanced/runtime";
import { createContext, type ReactNode, useContext } from "react";

type OverviewApis = {
  school: typeof import("@bod/school");
  timetable: typeof import("@bod/timetable");
  classbook: typeof import("@bod/classbook");
};

const OverviewApiContext = createContext<OverviewApis | null>(null);

export async function loadOverviewApis(): Promise<OverviewApis> {
  const [school, timetable, classbook] = await Promise.all([
    loadRemote<OverviewApis["school"]>("school/public"),
    loadRemote<OverviewApis["timetable"]>("timetable/public"),
    loadRemote<OverviewApis["classbook"]>("classbook/public"),
  ]);
  if (!school || !timetable || !classbook)
    throw new Error(moduleI18n.t("application:copy.overviewUnavailable"));
  return { school, timetable, classbook };
}

export function OverviewApiProvider({
  value,
  children,
}: {
  value: OverviewApis;
  children: ReactNode;
}) {
  return <OverviewApiContext.Provider value={value}>{children}</OverviewApiContext.Provider>;
}

export function useOverviewApis() {
  const apis = useContext(OverviewApiContext);
  if (!apis) throw new Error("OverviewApiProvider is required.");
  return apis;
}
