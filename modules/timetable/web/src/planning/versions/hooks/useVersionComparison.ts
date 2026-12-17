import { recordQueries, useRecordCatalog } from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { compareVersions } from "../comparison";
import { versionQueries } from "../queries";

export function useVersionComparison(versionId: string, planId: string) {
  const { getResource } = useRecordCatalog();
  const versions = useQuery(recordQueries.all(getResource("timetable_versions")));
  const available = (versions.data ?? []).filter((row) => row.teaching_plan_id === planId);
  const [selected, setSelected] = useState("");
  const second =
    available.find((row) => row.id === selected && row.id !== versionId) ??
    available.find((row) => row.id !== versionId);
  const before = useQuery(versionQueries.overview(versionId));
  const after = useQuery(versionQueries.overview(String(second?.id ?? "")));
  const ready =
    !!second && before.isSuccess && after.isSuccess && before.data.plan.id === after.data.plan.id;
  return {
    versions,
    available,
    selected: String(second?.id ?? ""),
    setSelected,
    before,
    after,
    ready,
    differences: ready ? compareVersions(before.data, after.data) : [],
  };
}
