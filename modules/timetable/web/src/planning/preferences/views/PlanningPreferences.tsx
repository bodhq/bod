import type { Row } from "@bod/core";
import type { PreferenceCode } from "../options";

import {
  Button,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  RecordRow,
  removeRow,
  request,
  resourcePath,
  rowLabel,
  useConfirm,
  useRecordCatalog,
  useRecordQuery,
  useTranslation,
  useWorkspaceRefresh,
  ValueText,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { usePlanningCommand } from "../../../workspace/usePlanningCommand";
import { usePlanningData } from "../../../workspace/usePlanningData";
import { useVersionOverview } from "../../versions/useVersionOverview";
import { applyPreferenceDefaults, getPreferenceProfile } from "../api";
import { preferenceCodes, scopedPreferences } from "../options";
import { PriorityEditor } from "../PriorityEditor";

export function PlanningPreferences({ version }: { version: Row }) {
  const { t } = useTranslation("timetable");
  const profile = useQuery({
    queryKey: [...workspaceKey, "preference-defaults"],
    queryFn: ({ signal }) => getPreferenceProfile(signal),
    staleTime: Infinity,
  });
  const command = usePlanningCommand();
  const [editing, setEditing] = useState<{ code: PreferenceCode; row?: Row } | null>(null);
  const query = useRecordQuery("timetable_preferences"),
    overview = useVersionOverview(String(version.id));
  const planning = usePlanningData({
    collections: [
      "teaching_groups",
      ...(editing && ["prefer_near_office", "prefer_room"].includes(editing.code) ? ["rooms"] : []),
    ],
    includeDirectory: false,
  });
  const { getResource } = useRecordCatalog(),
    refresh = useWorkspaceRefresh(),
    confirm = useConfirm();
  const resource = getResource("timetable_preferences");
  const isBaseRule = (row: Row) =>
    profile.data?.rules.some((rule) => rule.code === row.code && !rule.requires_target) &&
    !(row.code === "lunch_break" && (row.parameters as Row | null)?.group_id);
  const remove = useMutation({
    mutationFn: (row: Row) =>
      isBaseRule(row)
        ? request("PATCH", resourcePath(resource, row), { body: { weight: 0 } })
        : removeRow(resource, row),
    onSuccess: () => refresh(),
  });
  const install = useMutation({
    retry: false,
    mutationFn: () =>
      command(`preference-defaults:${version.id}`, overview.overview?.revision ?? "", {}, (body) =>
        applyPreferenceDefaults(String(version.id), body),
      ),
    onSuccess: () => refresh(),
  });
  const missingDefaults =
    profile.data?.rules.filter(
      (rule) =>
        !rule.requires_target &&
        !(query.data ?? []).some(
          (row) => row.timetable_version_id === version.id && row.code === rule.code,
        ),
    ) ?? [];
  const targets = {
    subject_id: overview.names.subjects ?? {},
    group_id: overview.names.teaching_groups ?? {},
    teaching_assignment_id: Object.fromEntries(
      overview.assignments.map((row) => [
        String(row.id),
        [
          overview.names.subjects?.[String(row.subject_id)],
          overview.names.teaching_groups?.[String(row.group_id)],
          overview.names.users?.[String(row.teacher_id)],
        ]
          .filter(Boolean)
          .join(" / "),
      ]),
    ),
  };
  const ruleName = (row: Row) => {
    const p = (row.parameters ?? {}) as Row;
    return (
      overview.names.users?.[String(p.teacher_id)] ??
      targets.teaching_assignment_id[String(p.teaching_assignment_id)] ??
      targets.subject_id[String(p.subject_id)] ??
      targets.group_id[String(p.group_id)] ??
      t("commands.global")
    );
  };
  const writable = version.status === "draft";
  const editingDefault = profile.data?.rules.find((rule) => rule.code === editing?.code);
  if (query.isPending || overview.loading || profile.isPending)
    return <LoadingState>{t("priority.loading")}</LoadingState>;
  if (query.isError || overview.error || profile.isError)
    return (
      <ErrorState
        error={query.error ?? overview.error ?? profile.error}
        onRetry={() => {
          void query.refetch();
          void profile.refetch();
          void overview.retry();
        }}
      />
    );
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("priority.title")}
        description={t("priority.defaultsDescription")}
        actions={
          writable &&
          !!missingDefaults.length && (
            <Button isLoading={install.isPending} onClick={() => install.mutate()}>
              {t("priority.installDefaults")}
            </Button>
          )
        }
      />
      {!!missingDefaults.length && (
        <p>{t("priority.missingDefaults", { count: missingDefaults.length })}</p>
      )}
      {install.isError && <ErrorState error={install.error} onRetry={() => overview.retry()} />}
      {install.isSuccess && (
        <p role="status">
          {t("priority.defaultsInstalled", { count: install.data.created_rule_ids.length })}
        </p>
      )}
      {!writable && <p>{t("studio.readOnlyHint")}</p>}
      {remove.isError && <ErrorState error={remove.error} />}
      <ul className="ui-plain-list">
        {preferenceCodes.map((code) => {
          const definition = profile.data?.rules.find((rule) => rule.code === code);
          const rows = query.data.filter(
            (row) => row.timetable_version_id === version.id && row.code === code,
          );
          return (
            <RecordRow
              key={code}
              title={t(`priority.${code}`)}
              metadata={
                <ValueText>
                  {rows.length
                    ? t("commands.rules", { count: rows.length })
                    : t(
                        definition?.requires_target
                          ? "priority.targetRequired"
                          : "priority.notConfigured",
                      )}
                </ValueText>
              }
              actions={
                (scopedPreferences.has(code) || !rows.length) &&
                writable && (
                  <Button
                    variant="secondary"
                    disabled={
                      remove.isPending ||
                      (["prefer_near_office", "prefer_room"].includes(code) && !planning.canRooms)
                    }
                    onClick={() => setEditing({ code })}
                  >
                    {t(scopedPreferences.has(code) ? "commands.addRule" : "priority.configure")}
                  </Button>
                )
              }
            >
              <p>{t(`priority.hint.${code}`)}</p>
              {!!rows.length && (
                <ul className="ui-plain-list">
                  {rows.map((row) => (
                    <RecordRow
                      key={String(row.id)}
                      title={ruleName(row)}
                      metadata={
                        <ValueText tone={Number(row.weight) > 0 ? "info" : "neutral"}>
                          {code === "lunch_break"
                            ? t(
                                Number(row.weight) > 0
                                  ? "priority.lunchRequired"
                                  : "priority.disabled",
                              )
                            : t(Number(row.weight) > 0 ? "priority.enabled" : "priority.disabled", {
                                weight: Number(row.weight),
                              })}
                        </ValueText>
                      }
                      actions={
                        <div className="page-actions">
                          <Button
                            variant="secondary"
                            disabled={remove.isPending || install.isPending}
                            onClick={() => setEditing({ code, row })}
                          >
                            {t(writable ? "commands.editRule" : "priority.configure")}
                          </Button>
                          {writable && (
                            <Button
                              variant="secondary"
                              tone="danger"
                              disabled={remove.isPending || install.isPending}
                              onClick={() =>
                                confirm({
                                  title: t(
                                    definition?.requires_target
                                      ? "commands.removeRule"
                                      : "priority.disableRule",
                                  ),
                                  description: t(
                                    definition?.requires_target
                                      ? "commands.removeRuleHint"
                                      : "priority.disableRuleHint",
                                  ),
                                  confirmLabel: t(
                                    definition?.requires_target
                                      ? "commands.removeRule"
                                      : "priority.disableRule",
                                  ),
                                  destructive: true,
                                  onConfirm: () => remove.mutateAsync(row),
                                })
                              }
                            >
                              {t(
                                definition?.requires_target
                                  ? "commands.removeRule"
                                  : "priority.disableRule",
                              )}
                            </Button>
                          )}
                        </div>
                      }
                    />
                  ))}
                </ul>
              )}
            </RecordRow>
          );
        })}
      </ul>
      {editing &&
        editingDefault &&
        (planning.loading ? (
          <LoadingState>{t("priority.loading")}</LoadingState>
        ) : planning.errors.length ? (
          <ErrorState message={t("priority.referencesFailed")} onRetry={planning.retry} />
        ) : (
          <PriorityEditor
            key={String(editing.row?.id ?? editing.code)}
            code={editing.code}
            current={editing.row}
            definition={editingDefault}
            version={version}
            teachers={overview.names.users ?? {}}
            rooms={Object.fromEntries(
              planning
                .rows("rooms")
                .filter((row) => row.is_active !== false)
                .map((row) => [String(row.id), rowLabel(row)]),
            )}
            targets={targets}
            classes={Object.fromEntries(
              planning
                .rows("teaching_groups")
                .filter((group) => group.source_class_id)
                .map((group) => [String(group.id), String(group.name)]),
            )}
            onClose={() => setEditing(null)}
          />
        ))}
    </Panel>
  );
}
