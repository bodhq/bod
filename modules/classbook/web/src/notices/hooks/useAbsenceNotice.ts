import type { AbsenceExcuseRequestsRead, AbsenceNotice } from "@bod/api-client";

import {
  addDays,
  personIdFor,
  schoolInstant,
  today,
  useAuthUser,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { resolveChild } from "@bod/school";
import { useState } from "react";

import { useClassbookChildren } from "../../workspace/hooks/useClassbookChildren";
import { isUncertainClassbookError } from "../../workspace/hooks/useClassbookCommand";
import { useNoticeActions } from "../api";

export function useAbsenceNotice(
  studentId: string,
  onCreated?: (id: string, student: string) => void,
) {
  const { t } = useTranslation("classbook");
  const user = useAuthUser();
  const can = usePermissions();
  const { parent, children, available } = useClassbookChildren();
  const actions = useNoticeActions();
  const [retry, setRetry] = useState<Omit<AbsenceNotice, "command_id"> | null>(null);
  const [values, setValues] = useState({
    student: studentId || (parent ? "" : (personIdFor(user) ?? "")),
    starts: `${addDays(today(), 1)}T08:00`,
    ends: `${addDays(today(), 1)}T14:00`,
    reason: "",
  });
  const child =
    values.student || available.length === 1 ? resolveChild(available, values.student) : undefined;
  const student = parent ? (child?.student_id ?? "") : (personIdFor(user) ?? "");
  let starts = "",
    ends = "";
  try {
    starts = schoolInstant(values.starts);
    ends = schoolInstant(values.ends);
  } catch {
    // neuplne datum zustava ve formulari k oprave
  }
  const issue:
    | "notice.invalidDate"
    | "notice.invalidOrder"
    | "notice.past"
    | "notice.tooLong"
    | null =
    !starts || !ends
      ? "notice.invalidDate"
      : starts >= ends
        ? "notice.invalidOrder"
        : Date.parse(starts) <= Date.now()
          ? "notice.past"
          : Date.parse(ends) - Date.parse(starts) > 366 * 86400000
            ? "notice.tooLong"
            : null;
  const allowed = can("attendance.request");
  const disabled =
    !allowed ||
    !student ||
    (retry ? retry.student_id !== student : !!issue || !values.reason.trim()) ||
    (parent && (!children.isSuccess || children.isFetching));
  return {
    t,
    values,
    setValues,
    student,
    parent,
    children,
    issue,
    allowed,
    disabled,
    uncertain: !!retry,
    submit: async () => {
      if (disabled) throw new Error(t(issue ?? "notice.selectChild"));
      const payload = retry ?? {
        student_id: student,
        starts_at: starts,
        ends_at: ends,
        reason: values.reason.trim(),
      };
      let result: AbsenceExcuseRequestsRead;
      try {
        result = await actions.announce(payload);
      } catch (error) {
        setRetry(isUncertainClassbookError(error) ? payload : null);
        throw error;
      }
      setRetry(null);
      onCreated?.(result.id, result.student_id);
      return result;
    },
  };
}
