import { createContext, type ReactNode, useContext } from "react";

import "../i18n";

type OverviewApis = {
  school: typeof import("@bod/school");
  timetable: typeof import("@bod/timetable");
  classbook: typeof import("@bod/classbook");
};

type AvailableApis = { [K in keyof OverviewApis]: OverviewApis[K] | null };
const OverviewApiContext = createContext<AvailableApis | null>(null);

// verejne exporty jsou uz inicializovane pri nacteni katalogu
export function overviewApis(apis: ReadonlyMap<string, unknown>): AvailableApis {
  const get = <K extends keyof OverviewApis>(id: K) =>
    (apis.get(id) as OverviewApis[K] | undefined) ?? null;
  return { school: get("school"), timetable: get("timetable"), classbook: get("classbook") };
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
