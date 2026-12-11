import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";

import {
  Button,
  DetailList,
  ErrorState,
  LoadingState,
  PanelHeader,
  type Row,
  useRecordQuery,
  useTranslation,
} from "@bod/core";

import { RuleSummary } from "../../preferences/RuleSummary";

export function GenerationRuleSummary({
  model,
  onEdit,
}: {
  model: ReturnType<typeof useTimetableStudio>;
  onEdit?: () => void;
}) {
  const { t } = useTranslation("timetable");
  const query = useRecordQuery("timetable_preferences");
  const rows = (query.data ?? []).filter((row) => row.timetable_version_id === model.version.id);
  return (
    <div className="ui-stack">
      <PanelHeader
        title={t("generator.rulesTitle")}
        description={t("generator.rulesHint")}
        actions={
          onEdit && (
            <Button variant="secondary" onClick={onEdit}>
              {t("generator.editRules")}
            </Button>
          )
        }
      />
      <p>{t("priority.required.collisions")}</p>
      {query.isLoading ? (
        <LoadingState layout="inline">{t("priority.loading")}</LoadingState>
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <DetailList
          items={(
            ["lunch_break", "minimize_gaps", "avoid_late_ends", "spread_subjects"] as const
          ).map((code) => ({
            key: code,
            label: t(`priority.${code}`),
            value: rows.some((row) => row.code === code) ? (
              <div className="ui-stack">
                {rows
                  .filter((row) => row.code === code)
                  .map((row) => (
                    <p key={String(row.id)}>
                      {(row.parameters as Row)?.teacher_id
                        ? `${model.name((row.parameters as Row).teacher_id, "users", t("studio.teacher"))}: `
                        : (row.parameters as Row)?.group_id
                          ? `${model.name((row.parameters as Row).group_id, "teaching_groups", t("studio.group"))}: `
                          : ""}
                      {Number(row.weight) > 0 ? (
                        <RuleSummary code={code} parameters={(row.parameters ?? {}) as Row} />
                      ) : (
                        t("priority.disabled")
                      )}
                    </p>
                  ))}
              </div>
            ) : (
              t("priority.notConfigured")
            ),
          }))}
        />
      )}
      <p>{t("generator.searchHint")}</p>
    </div>
  );
}
