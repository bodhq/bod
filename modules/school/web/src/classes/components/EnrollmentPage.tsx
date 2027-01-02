import type { EnrollmentContext } from "../hooks/useBulkEnrollment";

import {
  addDays,
  Button,
  DateRangePicker,
  DateText,
  DetailList,
  EmptyState,
  ErrorState,
  FormActions,
  FormGrid,
  LoadingState,
  rowLabel,
  Select,
  SelectionPicker,
  Stack,
  StepProgress,
  TaskPage,
  useDiscardChanges,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";

import { gradeCategory } from "../../groups/grade-category";
import { enrollmentLimit, useBulkEnrollment } from "../hooks/useBulkEnrollment";
import { EnrollmentReview } from "./EnrollmentReview";

// pro upravu zarazeni zaka, dopady zkontroluj pred potvrzenim.
export function EnrollmentPage({
  onClose,
  ...context
}: EnrollmentContext & { onClose: () => void }) {
  const { t } = useTranslation("school");
  const m = useBulkEnrollment(context);
  const close = useDiscardChanges(m.dirty, m.pending, onClose);
  const source = m.classes.data?.find((row) => row.id === m.sourceId);
  const reviewing = !!m.snapshot;
  return (
    <TaskPage
      open
      title={t(
        m.sourceId
          ? "enrollment.transfer"
          : context.student
            ? "registry.enroll"
            : "enrollment.title",
      )}
      description={
        reviewing || m.saved
          ? undefined
          : t(m.sourceId ? "enrollment.transferHint" : "enrollment.atomicHint")
      }
      onClose={close}
      busy={m.pending}
      contentKey={
        m.saved ? "result" : m.assign.isError ? "failure" : reviewing ? "review" : "selection"
      }
    >
      <Stack>
        <StepProgress
          compactOnNarrow
          steps={[
            t(context.student ? "enrollment.destination" : "enrollment.selectStep"),
            t("enrollment.reviewStep"),
          ]}
          completed={m.saved ? [true, true] : undefined}
          current={reviewing ? 1 : 0}
        />
        {!reviewing && !m.saved && (
          <>
            {context.student && (
              <ValueGroup>
                <strong>{context.student.name}</strong>
                {source && (
                  <ValueText>
                    {t("enrollment.source")} {rowLabel(source)}
                  </ValueText>
                )}
              </ValueGroup>
            )}
            <FormGrid>
              <DateRangePicker
                required
                allowOpenEnd
                label={t("student.period")}
                min={m.scope?.interval.start}
                max={m.scope?.interval.end ? addDays(m.scope.interval.end, -1) : undefined}
                value={{ from: m.date, to: m.lastDay }}
                onChange={({ from, to }) => {
                  if (from !== m.date) m.setDate(from);
                  m.setLastDay(to);
                }}
              />
              {m.classes.isSuccess && !!m.availableClasses.length && (
                <Select
                  searchable
                  label={t("enrollment.target")}
                  value={m.target}
                  onValueChange={m.setTarget}
                >
                  <option value="">{t("enrollment.choose")}</option>
                  {m.availableClasses.map((row) => (
                    <option
                      data-category={gradeCategory(row)}
                      key={String(row.id)}
                      value={String(row.id)}
                    >
                      {rowLabel(row)}
                    </option>
                  ))}
                </Select>
              )}
            </FormGrid>
            {m.lastDay && m.sourceId && <p>{t("people.noReturn")}</p>}
          </>
        )}
        {m.saved > 0 ? (
          <>
            <p role="status">{t("enrollment.savedAtomic", { count: m.saved })}</p>
            <DetailList
              items={[
                {
                  key: "target",
                  label: t("enrollment.destination"),
                  value: m.snapshot?.data.rows[0]?.target_class_name ?? t("enrollment.target"),
                },
                {
                  key: "until",
                  label: t("people.lastDay"),
                  value: (
                    <DateText
                      value={addDays(
                        m.snapshot?.data.planned_until ?? m.scope?.interval.end ?? m.date,
                        -1,
                      )}
                    />
                  ),
                },
                {
                  key: "from",
                  label: t("enrollment.effectiveOn"),
                  value: <DateText value={m.snapshot?.data.effective_on ?? m.date} />,
                },
              ]}
            />
            <p>{t("enrollment.afterTransfer")}</p>
            <div className="form-actions">
              <Button onClick={onClose}>{t("enrollment.finish")}</Button>
            </div>
          </>
        ) : reviewing ? (
          <>
            {m.assign.error && (
              <ErrorState
                title={m.rejected ? t("enrollment.rejected") : undefined}
                error={m.assign.error}
              />
            )}
            {m.rejected && <p>{t("enrollment.reviewTarget")}</p>}
            {m.uncertain && <p role="alert">{t("enrollment.uncertain")}</p>}
            {m.preview.error && <ErrorState error={m.preview.error} />}
            <EnrollmentReview m={m} />
            <FormActions
              dirty
              backLabel={m.rejected ? t("enrollment.editSelection") : undefined}
              onCancel={close}
              onBack={m.uncertain ? undefined : m.edit}
              pending={m.pending}
              submitLabel={t(
                m.needsPreview ? "enrollment.refreshPreview" : "enrollment.confirmAtomic",
              )}
              onSubmit={() => (m.needsPreview ? m.preview.mutate() : m.assign.mutate())}
            />
          </>
        ) : !m.validDate ? (
          <p role="alert">{t("enrollment.chooseDate")}</p>
        ) : (!context.student && m.candidates.isPending) || m.classes.isPending ? (
          <LoadingState />
        ) : (!context.student && m.candidates.isError) || m.classes.isError ? (
          <ErrorState
            error={m.candidates.error ?? m.classes.error}
            onRetry={() => {
              void m.candidates.refetch();
              void m.classes.refetch();
            }}
          />
        ) : !m.availableClasses.length ? (
          <EmptyState title={t("enrollment.noClasses")} />
        ) : (
          <>
            <ValueGroup>
              <ValueText>{m.scope?.interval.label}</ValueText>
              {!context.student && (
                <ValueText>
                  {t("enrollment.available", { count: m.candidates.data?.length ?? 0 })}
                </ValueText>
              )}
            </ValueGroup>
            {!context.student && (
              <SelectionPicker
                key={m.date}
                label={t("enrollment.selectStep")}
                value={m.selected}
                onChange={m.setSelected}
                bulk
                limit={enrollmentLimit}
                options={(m.candidates.data ?? []).map((row) => ({
                  value: row.id,
                  label: row.name,
                }))}
              />
            )}
            {m.preview.isError && <ErrorState error={m.preview.error} />}
            <FormActions
              onCancel={close}
              dirty={m.dirty}
              pending={m.preview.isPending}
              disabled={
                !m.target ||
                !m.validDate ||
                !m.selected.length ||
                m.selected.length > enrollmentLimit
              }
              submitLabel={t("enrollment.reviewAtomic")}
              onSubmit={() => {
                m.preview.mutate();
              }}
            />
          </>
        )}
      </Stack>
    </TaskPage>
  );
}
