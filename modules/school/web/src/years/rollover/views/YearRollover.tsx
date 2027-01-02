import {
  Button,
  Checkbox,
  DetailList,
  DetailSection,
  EmptyState,
  ErrorState,
  FormActions,
  FormGrid,
  LoadingState,
  NavigationLink,
  Panel,
  PanelHeader,
  PanelToolbar,
  rowLabel,
  Select,
  Stack,
  StepProgress,
  TaskPage,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { RolloverClasses } from "../components/RolloverClasses";
import { RolloverResume } from "../components/RolloverResume";
import { RolloverReview } from "../components/RolloverReview";
import { useYearRollover } from "../hooks/useYearRollover";

export function YearRollover({ ready }: { ready: boolean }) {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const [open, setOpen] = useState(false);
  if (!can("school.manage") || !can("users.manage")) return null;
  return (
    <>
      <Panel>
        <PanelHeader
          title={t("rollover.title")}
          description={t(ready ? "rollover.intro" : "rollover.needNext")}
        />
        <PanelToolbar>
          {ready ? (
            <Button variant="secondary" onClick={() => setOpen(true)}>
              {t("rollover.open")}
            </Button>
          ) : undefined}
        </PanelToolbar>
      </Panel>
      {open && <RolloverPage onClose={() => setOpen(false)} />}
    </>
  );
}

function RolloverPage({ onClose }: { onClose: () => void }) {
  const m = useYearRollover(onClose),
    { t } = m;
  const can = usePermissions();
  const completed = !!m.result;
  const ready = !!m.source && !!m.target && m.sourceClasses.length > 0;
  return (
    <TaskPage
      open
      title={t("rollover.title")}
      description={m.step === 0 && !m.result && !m.showRecovery ? t("rollover.hint") : undefined}
      onClose={m.close}
      busy={m.pending}
      contentKey={completed ? "completed" : m.showRecovery ? "recovery" : String(m.step)}
    >
      <section
        aria-label={t(
          m.result
            ? "rollover.completed"
            : m.showRecovery
              ? "rollover.savedFound"
              : m.step === 0
                ? "rollover.stepYears"
                : m.step === 1
                  ? "rollover.stepClasses"
                  : "rollover.stepReview",
        )}
        className="ui-stack"
      >
        {m.showRecovery ? (
          <RolloverResume model={m} />
        ) : m.result ? (
          <>
            <DetailSection title={t("rollover.completed")}>
              <DetailList
                items={[
                  {
                    key: "classes",
                    label: t("rollover.classes"),
                    value: m.result.class_ids.length,
                  },
                  { key: "students", label: t("rollover.students"), value: m.result.student_count },
                  {
                    key: "graduates",
                    label: t("rollover.graduated"),
                    value: m.result.graduated_student_ids.length,
                  },
                  { key: "groups", label: t("rollover.groups"), value: m.result.group_ids.length },
                  ...(m.copyTeaching && m.preview
                    ? [
                        {
                          key: "plans",
                          label: t("rollover.plans"),
                          value: m.preview.teaching_plan_count,
                        },
                        {
                          key: "assignments",
                          label: t("rollover.copiedAssignments"),
                          value: m.preview.copied_assignment_ids?.length ?? 0,
                        },
                        {
                          key: "rules",
                          label: t("rollover.copiedRules"),
                          value: m.preview.preference_review?.length ?? 0,
                        },
                      ]
                    : []),
                ]}
              />
              <p>{t("rollover.afterwards")}</p>
              {!!m.result.group_ids.length && m.target && (
                <NavigationLink
                  href={`/app/school?evidence=teaching_groups&schoolYear=${encodeURIComponent(String(m.target.id))}`}
                  onClick={m.close}
                >
                  {t("rollover.checkGroups", { year: rowLabel(m.target) })}
                </NavigationLink>
              )}
            </DetailSection>
            <FormActions onSubmit={m.close} submitLabel={t("rollover.done")} />
          </>
        ) : (
          <>
            <StepProgress
              compactOnNarrow
              steps={[t("rollover.stepYears"), t("rollover.stepClasses"), t("rollover.stepReview")]}
              current={m.step}
            />
            {m.pendingData ? (
              <LoadingState>{t("rollover.loading")}</LoadingState>
            ) : m.dataError ? (
              <ErrorState error={m.dataError} onRetry={m.reload} />
            ) : (
              <fieldset disabled={m.pending || m.confirmationUncertain} className="ui-stack">
                {m.step === 0 ? (
                  <>
                    <FormGrid>
                      <Select
                        label={t("rollover.sourceYear")}
                        value={String(m.source?.id ?? "")}
                        onValueChange={m.chooseSource}
                      >
                        {m.sortedYears.map((year) => (
                          <option key={String(year.id)} value={String(year.id)}>
                            {rowLabel(year)}
                          </option>
                        ))}
                      </Select>
                      <Select
                        label={t("rollover.targetYear")}
                        value={String(m.target?.id ?? "")}
                        onValueChange={m.chooseTarget}
                      >
                        <option value="">{t("rollover.chooseTarget")}</option>
                        {m.targetYears.map((year) => (
                          <option key={String(year.id)} value={String(year.id)}>
                            {rowLabel(year)}
                          </option>
                        ))}
                      </Select>
                    </FormGrid>
                    {!m.targetYears.length ? (
                      <EmptyState title={t("rollover.noTarget")}>
                        <p>{t("rollover.noTargetHint")}</p>
                      </EmptyState>
                    ) : (
                      !m.sourceClasses.length && <EmptyState title={t("rollover.noClasses")} />
                    )}
                    <DetailSection title={t("rollover.options")}>
                      <Stack>
                        <Checkbox
                          label={t("rollover.copyGroups")}
                          checked={m.copyGroups}
                          onChange={(e) => m.setCopyGroups(e.target.checked)}
                        />
                        {can("timetable.edit") && (
                          <Checkbox
                            label={t("rollover.copyTeaching")}
                            checked={m.copyTeaching}
                            onChange={(e) => m.setCopyTeaching(e.target.checked)}
                          />
                        )}
                        <p>{t("rollover.workloadHint")}</p>
                      </Stack>
                    </DetailSection>
                  </>
                ) : m.step === 1 ? (
                  <RolloverClasses model={m} />
                ) : (
                  <RolloverReview model={m} />
                )}
              </fieldset>
            )}
            {m.error && !m.handledError && !m.confirmationUncertain && (
              <ErrorState error={m.error} message={m.errorMessage} />
            )}
            <FormActions
              onCancel={m.close}
              onBack={m.step > 0 && !m.confirmationUncertain ? m.back : undefined}
              dirty={m.dirty && !m.confirmationUncertain}
              cancelLabel={m.confirmationUncertain ? t("rollover.closeUnverified") : undefined}
              pending={m.pending}
              status={
                m.confirmationUncertain ? (
                  <span role="status">{t("rollover.confirmationUncertain")}</span>
                ) : m.storageFailed ? (
                  <span role="status">{t("rollover.storageFailed")}</span>
                ) : undefined
              }
              disabled={
                m.pendingData ||
                !!m.dataError ||
                (m.step === 0
                  ? !ready
                  : m.step === 1
                    ? !m.valid || !m.validDestinations || !m.validVersions
                    : m.confirmationUncertain
                      ? m.review.isFetching
                      : m.needsPreview
                        ? !m.valid ||
                          !m.validDestinations ||
                          !m.validVersions ||
                          m.review.isFetching
                        : !m.canConfirm || !m.acknowledged)
              }
              submitLabel={t(
                m.step === 0
                  ? "rollover.next"
                  : m.step === 1
                    ? "rollover.preview"
                    : m.confirmationUncertain
                      ? "rollover.verifyResult"
                      : m.needsPreview
                        ? "rollover.refreshPreview"
                        : "rollover.confirm",
              )}
              onSubmit={() =>
                m.step === 0
                  ? m.next()
                  : m.confirmationUncertain
                    ? m.recover.mutate()
                    : m.step === 1 || m.needsPreview
                      ? m.makePreview.mutate()
                      : m.confirm.mutate()
              }
            />
          </>
        )}
      </section>
    </TaskPage>
  );
}
