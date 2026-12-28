import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";

import {
  Button,
  DialogActions,
  ErrorState,
  InfoSection,
  LoadingState,
  type Row,
  Stack,
  useRecordQuery,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck, SlidersHorizontal } from "lucide-react";

import { preferenceProfileQuery } from "../../preferences/api";
import { RuleSummary } from "../../preferences/components/RuleSummary";
import { preferenceCodes } from "../../preferences/options";

export function GenerationRuleSummary({
  model,
  onEdit,
}: {
  model: ReturnType<typeof useTimetableStudio>;
  onEdit?: () => void;
}) {
  const { t } = useTranslation("timetable");
  const profile = useQuery(preferenceProfileQuery);
  const query = useRecordQuery("timetable_preferences");
  const rows = (query.data ?? []).filter(
    (row) => row.timetable_version_id === model.version.id && Number(row.weight) > 0,
  );
  return (
    <Stack>
      {onEdit && (
        <DialogActions>
          <div className="page-actions">
            <Button variant="secondary" onClick={onEdit}>
              {t("generator.editRules")}
            </Button>
          </div>
        </DialogActions>
      )}
      {query.isLoading || profile.isPending ? (
        <LoadingState layout="detail">{t("priority.loading")}</LoadingState>
      ) : query.isError || profile.isError ? (
        <ErrorState
          error={query.error ?? profile.error}
          onRetry={() => {
            void query.refetch();
            void profile.refetch();
          }}
        />
      ) : (
        (["required", "preferences"] as const).map((category) => {
          const codes = preferenceCodes.filter((code) => {
            const definition = profile.data.rules.find((rule) => rule.code === code);
            return (
              definition &&
              (definition.enforcement === "required") === (category === "required") &&
              rows.some((item) => item.code === code)
            );
          });
          const required = category === "required";
          return (
            <InfoSection
              key={category}
              title={t(`priority.${category}`)}
              icon={required ? <ShieldCheck size={18} /> : <SlidersHorizontal size={18} />}
              items={[
                ...(required
                  ? (["collisions", "coverage", "availability", "transfers"] as const).map(
                      (rule) => ({
                        key: rule,
                        label: t(`generator.condition.${rule}`),
                        content: t(`priority.required.${rule}`),
                      }),
                    )
                  : !codes.length
                    ? [{ key: "none", content: t("generator.noPreferences") }]
                    : []),
                ...codes.map((code) => {
                  const matching = rows.filter((row) => row.code === code);
                  return {
                    key: code,
                    label: t(`priority.${code}`),
                    content: (
                      <Stack spacing="related">
                        {matching.map((row) => {
                          const params = (row.parameters ?? {}) as Row;
                          const assignment = model.assignments.find(
                            (item) => item.id === params.teaching_assignment_id,
                          );
                          const who = params.teacher_id
                            ? model.name(params.teacher_id, "users", t("studio.teacher"))
                            : params.group_id
                              ? model.name(params.group_id, "teaching_groups", t("studio.group"))
                              : assignment
                                ? model.label(assignment)
                                : params.subject_id
                                  ? model.name(params.subject_id, "subjects", t("studio.teaching"))
                                  : "";
                          return (
                            <p key={String(row.id)}>
                              {who && <strong>{who} </strong>}
                              <RuleSummary
                                code={code}
                                parameters={params}
                                roomName={(id) => model.name(id, "rooms", t("studio.room"))}
                              />
                            </p>
                          );
                        })}
                      </Stack>
                    ),
                  };
                }),
              ]}
            />
          );
        })
      )}
    </Stack>
  );
}
