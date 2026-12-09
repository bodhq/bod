import {
  Button,
  Checkbox,
  DetailList,
  DetailSection,
  Dialog,
  DialogActions,
  EmptyState,
  ErrorState,
  FormActions,
  LoadingState,
  Panel,
  PanelHeader,
  rowLabel,
  Select,
  StepProgress,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useEffect, useRef, useState } from "react";

import { RolloverClasses } from "./RolloverClasses";
import { RolloverReview } from "./RolloverReview";
import { useYearRollover } from "./useYearRollover";

export function YearRollover() {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const [open, setOpen] = useState(false);
  if (!can("school.manage") || !can("users.manage")) return null;
  return (
    <>
      <Panel>
        <PanelHeader
          title={t("rollover.title")}
          description={t("rollover.intro")}
          actions={<Button onClick={() => setOpen(true)}>{t("rollover.open")}</Button>}
        />
      </Panel>
      {open && <RolloverDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function RolloverDialog({ onClose }: { onClose: () => void }) {
  const m = useYearRollover(onClose),
    { t } = m;
  const can = usePermissions();
  const contentRef = useRef<HTMLElement>(null);
  const completed = !!m.result;
  // biome-ignore lint/correctness/useExhaustiveDependencies: zmena kroku obnovi fokus a zacatek posuvneho obsahu
  useEffect(() => {
    const content = contentRef.current;
    content?.focus({ preventScroll: true });
    content?.scrollIntoView({ block: "start" });
  }, [m.step, completed]);
  const ready = !!m.source && !!m.target && m.sourceClasses.length > 0;
  const canConfirm =
    !!m.review.data &&
    m.review.data.status === "preview" &&
    m.review.data.id === m.preview?.id &&
    m.review.data.revision === m.preview?.revision &&
    !m.review.isFetching &&
    !m.review.error &&
    m.acknowledged;
  return (
    <Dialog
      open
      title={t("rollover.title")}
      description={m.step === 0 && !m.result ? t("rollover.hint") : undefined}
      onClose={m.close}
      busy={m.pending}
      size="wide"
    >
      <section
        ref={contentRef}
        tabIndex={-1}
        aria-label={t(
          m.result
            ? "rollover.completed"
            : m.step === 0
              ? "rollover.stepYears"
              : m.step === 1
                ? "rollover.stepClasses"
                : "rollover.stepReview",
        )}
        className="ui-stack"
      >
        {m.result ? (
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
                ]}
              />
              <p>{t("rollover.afterwards")}</p>
            </DetailSection>
            <DialogActions>
              <Button onClick={m.close}>{t("rollover.done")}</Button>
            </DialogActions>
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
              <fieldset disabled={m.pending} className="ui-stack">
                {m.step === 0 ? (
                  <>
                    <div className="ui-form-grid">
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
                    </div>
                    {!m.targetYears.length ? (
                      <EmptyState title={t("rollover.noTarget")}>
                        <p>{t("rollover.noTargetHint")}</p>
                      </EmptyState>
                    ) : (
                      !m.sourceClasses.length && <EmptyState title={t("rollover.noClasses")} />
                    )}
                    <DetailSection title={t("rollover.options")}>
                      <div className="ui-stack">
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
                      </div>
                    </DetailSection>
                  </>
                ) : m.step === 1 ? (
                  <RolloverClasses model={m} />
                ) : (
                  <RolloverReview model={m} />
                )}
              </fieldset>
            )}
            {m.error && <ErrorState error={m.error} message={m.errorMessage} />}
            <FormActions
              onCancel={m.close}
              onBack={m.step > 0 ? m.back : undefined}
              dirty={m.dirty}
              pending={m.pending}
              disabled={
                m.pendingData ||
                !!m.dataError ||
                (m.step === 0 ? !ready : m.step === 1 ? !m.valid : !canConfirm)
              }
              submitLabel={t(
                m.step === 0
                  ? "rollover.next"
                  : m.step === 1
                    ? "rollover.preview"
                    : "rollover.confirm",
              )}
              onSubmit={() =>
                m.step === 0 ? m.next() : m.step === 1 ? m.makePreview.mutate() : m.confirm.mutate()
              }
            />
          </>
        )}
      </section>
    </Dialog>
  );
}
