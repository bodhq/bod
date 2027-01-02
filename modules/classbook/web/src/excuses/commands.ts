import type { AbsenceExcuseItemsRead, AbsenceExcuseRequestsRead, Decision } from "@bod/api-client";

import { useTranslation } from "@bod/core";

import { lessonLimits } from "../attendance/lesson-selection";
import { useClassbookCommand } from "../workspace/hooks/useClassbookCommand";

export function useExcuseActions() {
  const send = useClassbookCommand();
  const { t } = useTranslation("classbook");
  const validate = (ids: string[], lessonLimit: number) => {
    if (!ids.length || ids.length > lessonLimit || new Set(ids).size !== ids.length)
      throw new Error(t("copy.selectAbsences", { limit: lessonLimit }));
  };
  return {
    submit: (student: string, reason: string, ids: string[]) => {
      validate(ids, lessonLimits.request);
      if (!reason.trim()) throw new Error(t("copy.enterAReasonForExcusingTheAbsence"));
      return send({
        path: "/api/v1/classbook/excuse-requests",
        body: {
          student_id: student,
          reason: reason.trim(),
          attendance_record_ids: ids,
        },
      }) as Promise<AbsenceExcuseRequestsRead>;
    },
    decide: (id: string, ids: string[], decision: Decision["decision"], note: string) => {
      validate(ids, lessonLimits.review);
      return send({
        path: `/api/v1/classbook/excuse-requests/${id}/decide`,
        body: {
          record_ids: ids,
          decision,
          note: note.trim() || null,
        },
      }) as Promise<AbsenceExcuseItemsRead[]>;
    },
  };
}
