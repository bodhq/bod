import {
  Button,
  ButtonLink,
  Dialog,
  DialogActions,
  ErrorState,
  FormActions,
  RecordRow,
  StepProgress,
  useDiscardChanges,
  useSearchParams,
  useUnsavedChanges,
  ValueText,
} from "@bod/core";

import { AllocationReview } from "../components/AllocationReview";
import { AllocationClasses, AllocationStudents } from "../components/AllocationSetup";
import { useClassAllocation } from "../hooks/useClassAllocation";

export function ClassAllocation({ onClose }: { onClose: () => void }) {
  const m = useClassAllocation();
  const params = useSearchParams();
  const close = useDiscardChanges(m.dirty, m.pending, onClose);
  useUnsavedChanges(m.dirty);
  const advance = () => {
    m.prepare.reset();
    m.setStep(1);
    m.setOffset(0);
  };
  const back = () => {
    if (m.editing) {
      m.setEditing(null);
      return;
    }
    m.confirm.reset();
    m.prepare.reset();
    m.setStep(m.step === 2 ? 1 : 0);
    m.setOffset(0);
  };
  return (
    <Dialog
      open
      size="wide"
      title={m.t("allocation.title")}
      onClose={close}
      busy={m.pending}
      contentKey={`${m.step}:${m.editing ?? ""}:${!!m.result}`}
    >
      <div className="ui-stack">
        {m.result ? (
          <>
            <p role="status">{m.t("allocation.done")}</p>
            <ValueText>
              {m.t("allocation.createdCount", { count: m.result.classes.length })}
            </ValueText>
            <ValueText>
              {m.t("allocation.enrolledCount", { count: m.result.enrollments.length })}
            </ValueText>
            <ul className="ui-plain-list">
              {m.result.classes.map((row) => {
                const query = new URLSearchParams(params);
                query.set("evidence", "classes");
                query.set("record", row.class_id);
                return (
                  <RecordRow
                    key={row.class_id}
                    title={m.snapshot?.request.classes.find((item) => item.key === row.key)?.name}
                    actions={
                      <ButtonLink
                        variant="secondary"
                        href={`/app/school?${query}`}
                        onClick={onClose}
                      >
                        {m.t("allocation.openClass")}
                      </ButtonLink>
                    }
                  />
                );
              })}
            </ul>
            <DialogActions>
              <Button onClick={onClose}>{m.t("allocation.close")}</Button>
            </DialogActions>
          </>
        ) : (
          <>
            <StepProgress
              steps={[
                m.t("allocation.classesStep"),
                m.t("allocation.studentsStep"),
                m.t("allocation.reviewStep"),
              ]}
              current={m.step}
            />
            <fieldset disabled={m.pending} className="ui-stack">
              {m.step === 0 ? (
                <AllocationClasses m={m} />
              ) : m.step === 1 ? (
                <AllocationStudents m={m} />
              ) : (
                <AllocationReview m={m} />
              )}
            </fieldset>
            {m.prepare.error && <ErrorState error={m.prepare.error} />}
            {m.confirm.error && <ErrorState error={m.confirm.error} />}
            <FormActions
              dirty={m.dirty}
              onCancel={close}
              onBack={m.step > 0 && !m.editing ? back : undefined}
              pending={m.pending}
              disabled={
                m.step === 0
                  ? !m.validClasses
                  : m.step === 1
                    ? !m.editing && (m.students.length === 0 || m.candidates.isError)
                    : !m.snapshot?.data.confirmation_available
              }
              submitLabel={m.t(
                m.editing
                  ? "allocation.rulesBack"
                  : m.step === 0
                    ? "allocation.next"
                    : m.step === 1
                      ? "allocation.preview"
                      : "allocation.confirm",
              )}
              onSubmit={() =>
                m.editing
                  ? m.setEditing(null)
                  : m.step === 0
                    ? advance()
                    : m.step === 1
                      ? m.prepare.mutate()
                      : m.confirm.mutate()
              }
            />
          </>
        )}
      </div>
    </Dialog>
  );
}
