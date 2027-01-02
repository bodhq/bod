import type { GradeRead } from "@bod/api-client";

import {
  Button,
  Checkbox,
  DateText,
  Dialog,
  DialogActions,
  ErrorState,
  GroupCheckbox,
  RecordRow,
  Stack,
  toast,
  useTranslation,
  ValueGroup,
} from "@bod/core";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { GradeWeightValue } from "../../assessments/components/GradeWeight";
import { useGradeActions } from "../api";

type Draft = { grade: GradeRead; name: string };

export function DraftPublication({ drafts, disabled }: { drafts: Draft[]; disabled: boolean }) {
  const { t } = useTranslation("grading");
  const [review, setReview] = useState<Draft[] | null>(null);
  return (
    <>
      {drafts.length > 0 && (
        <Button disabled={disabled} onClick={() => setReview(drafts)}>
          {t("publishDrafts", { count: drafts.length })}
        </Button>
      )}
      {review && <Review drafts={review} close={() => setReview(null)} />}
    </>
  );
}

function Review({ drafts, close }: { drafts: Draft[]; close: () => void }) {
  const { t } = useTranslation("grading");
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const client = useQueryClient();
  const actions = useGradeActions();
  const [selected, setSelected] = useState(() => new Set(drafts.map(({ grade }) => grade.id)));
  const [done, setDone] = useState<string[]>([]);
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  const remaining = drafts.filter(({ grade }) => !done.includes(grade.id));
  const queue = remaining.filter(({ grade }) => selected.has(grade.id));
  async function publish() {
    if (busy || !queue.length) return;
    setBusy(true);
    setFailed("");
    let student = "";
    try {
      for (const { grade, name } of queue) {
        student = name;
        if (!mounted.current) return;
        await actions.publish(grade.id, { expected_revision: grade.revision }, false);
        setDone((ids) => [...ids, grade.id]);
      }
      if (!mounted.current) return;
      toast.success(t("publishedCount", { count: done.length + queue.length }));
      close();
    } catch {
      setFailed(student);
    } finally {
      void client.invalidateQueries({ queryKey: ["grading"] });
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      showCancel
      busy={busy}
      title={t("publishDrafts", { count: drafts.length })}
      description={t("draftNotice")}
      onClose={close}
    >
      <Stack spacing="compact">
        <GroupCheckbox
          label={t("academic.selectAll")}
          disabled={busy}
          checked={queue.length === remaining.length}
          some={queue.length > 0}
          onChange={(e) =>
            setSelected(new Set(e.target.checked ? remaining.map(({ grade }) => grade.id) : []))
          }
        />
        <ul className="ui-plain-list">
          {remaining.map(({ grade, name }) => (
            <RecordRow
              key={grade.id}
              title={
                <Checkbox
                  disabled={busy}
                  label={[name, grade.value].join(" · ")}
                  checked={selected.has(grade.id)}
                  onChange={(e) => {
                    const next = new Set(selected);
                    if (e.target.checked) next.add(grade.id);
                    else next.delete(grade.id);
                    setSelected(next);
                  }}
                />
              }
            >
              <ValueGroup>
                {grade.assessment_title}
                <DateText value={grade.graded_on} />
                <GradeWeightValue
                  weight={grade.weight}
                  unmapped={grade.scale_values?.[grade.value] == null}
                />
              </ValueGroup>
              {grade.comment && <p>{grade.comment}</p>}
            </RecordRow>
          ))}
        </ul>
        {actions.isError && (
          <>
            <p role="alert">{t("publicationStopped", { name: failed })}</p>
            <ErrorState error={actions.error} />
          </>
        )}
      </Stack>
      <DialogActions>
        <div className="form-actions">
          {done.length > 0 && (
            <span role="status">{t("publishedCount", { count: done.length })}</span>
          )}
          <Button variant="secondary" disabled={busy} onClick={close}>
            {t("back")}
          </Button>
          <Button disabled={!queue.length} isLoading={busy} onClick={publish}>
            {t("publishSelected", { count: queue.length })}
          </Button>
        </div>
      </DialogActions>
    </Dialog>
  );
}
