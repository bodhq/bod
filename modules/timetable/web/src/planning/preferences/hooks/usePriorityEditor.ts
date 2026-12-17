import type { Row } from "@bod/core";
import type { PreferenceDefault } from "../api";
import type { PreferenceCode } from "../options";

import {
  recordQueries,
  request,
  resourcePath,
  useAuthStore,
  useRecordCatalog,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { dailyEndOverrides } from "../daily-ends";
import { scopedPreferences } from "../options";

export function usePriorityEditor({
  code,
  current,
  definition,
  version,
  onSaved,
}: {
  code: PreferenceCode;
  current?: Row;
  definition: PreferenceDefault;
  version: Row;
  onSaved: () => void;
}) {
  const { t } = useTranslation("timetable");
  const client = useQueryClient();
  const [original] = useState(current);
  const [initialParameters] = useState<Row>(() => ({
    ...definition.parameters,
    ...(original && code === "avoid_late_ends" && "penalty_mode" in definition.parameters
      ? { penalty_mode: "days", day_weights: {}, latest_end_by_day: {} }
      : {}),
    ...(original && code === "minimize_gaps" && "student_weight" in definition.parameters
      ? { student_weight: 1 }
      : {}),
    ...((original?.parameters as Row) ?? {}),
  }));
  const initialWeight = String(original?.weight ?? definition.weight);
  const [weight, setWeight] = useState(initialWeight);
  const [parameters, setParameters] = useState(initialParameters);
  const dirty =
    weight !== initialWeight || JSON.stringify(parameters) !== JSON.stringify(initialParameters);
  const { getResource } = useRecordCatalog();
  const refresh = useWorkspaceRefresh();
  const resource = getResource("timetable_preferences");
  const save = useMutation({
    onMutate: () => useAuthStore.getState().sessionVersion,
    mutationFn: async () => {
      const session = useAuthStore.getState().sessionVersion;
      const body = { weight: Number(weight), parameters };
      const latestRows = await client.fetchQuery({ ...recordQueries.all(resource), staleTime: 0 });
      if (session !== useAuthStore.getState().sessionVersion)
        throw new Error(t("priority.sessionChanged"));
      const rows = latestRows.filter(
        (row) => row.code === code && row.timetable_version_id === version.id,
      );
      if (!original && code === "lunch_break") {
        const target = (values: Row) =>
          JSON.stringify([
            values.scope ?? "class",
            values.group_id ?? null,
            values.teacher_id ?? null,
          ]);
        if (rows.some((row) => target((row.parameters ?? {}) as Row) === target(parameters)))
          throw new Error(t("priority.lunchExists"));
      }
      const latest = original
        ? rows.find((row) => row.id === original.id)
        : scopedPreferences.has(code)
          ? undefined
          : rows[0];
      const fingerprint = (row: Row) => {
        const values = (row.parameters as Row) ?? {};
        const overrides = Object.fromEntries(
          Object.entries(dailyEndOverrides(values))
            .sort(([a], [b]) => Number(a) - Number(b))
            .map(([day, value]) => [day, value === null ? null : value.slice(0, 5)]),
        );
        const normalized: Row = {
          ...values,
          latest_end_by_day: Object.keys(overrides).length ? overrides : undefined,
        };
        return JSON.stringify([
          Number(row.weight),
          Object.entries(normalized)
            .filter(([, value]) => value != null && value !== "")
            .map(([key, value]) => [
              key,
              ["earliest_start", "latest_end", "window_start", "window_end"].includes(key) &&
              typeof value === "string"
                ? value.slice(0, 5)
                : value,
            ])
            .sort(([a], [b]) => String(a).localeCompare(String(b))),
        ]);
      };
      if (latest && fingerprint(latest) === fingerprint(body)) return;
      if (!original && rows.some((row) => fingerprint(row) === fingerprint(body))) return;
      if (!original && latest) {
        throw new Error(t("priority.changed"));
      }
      if (
        original &&
        (!latest || latest.id !== original.id || fingerprint(latest) !== fingerprint(original))
      )
        throw new Error(t("priority.changed"));
      if (original && resource.parsePatch)
        await request("PATCH", resourcePath(resource, original), {
          body: resource.parsePatch(body),
        });
      else
        await request("POST", resource.path, {
          body: resource.parseCreate({ ...body, timetable_version_id: version.id, code }),
        });
    },
    onSuccess: async (_data, _variables, session) => {
      if (session !== useAuthStore.getState().sessionVersion) return;
      onSaved();
      await refresh();
    },
  });
  return {
    weight,
    setWeight,
    parameters,
    change: (key: string, value: unknown) =>
      setParameters((previous) => ({ ...previous, [key]: value })),
    resetDefaults: () => {
      const references = Object.fromEntries(
        [
          "teacher_id",
          "office_room_id",
          "room_id",
          "teaching_assignment_id",
          "subject_id",
          "group_id",
        ]
          .filter((key) => parameters[key] != null && parameters[key] !== "")
          .map((key) => [key, parameters[key]]),
      );
      setParameters({
        ...definition.parameters,
        ...references,
        ...(code === "lunch_break" ? { scope: parameters.scope ?? "class" } : {}),
      });
      setWeight(String(definition.weight));
    },
    dirty,
    save,
  };
}
