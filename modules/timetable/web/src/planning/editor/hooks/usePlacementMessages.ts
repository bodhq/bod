import type { PlacementIssue, placementAdvice } from "../validation";

import { useTranslation } from "@bod/core";

export function usePlacementMessages() {
  const { t, i18n } = useTranslation("timetable");
  const issueSummary = (issue: PlacementIssue) =>
    t(`conflict.${issue.code}`, {
      count: issue.count ?? 0,
      capacity: issue.capacity ?? 0,
    });
  const issueDetails = (issue: PlacementIssue) => {
    if (!issue.entry) return null;
    const day = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
      weekday: "long",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(2024, 0, Number(issue.entry.day_of_week))));
    const time = issue.slot
      ? t("conflict.time", {
          day,
          from: String(issue.slot.start_time).slice(0, 5),
          to: String(issue.slot.end_time).slice(0, 5),
        })
      : day;
    return {
      subject: String(issue.assignment?.subject_name ?? t("studio.teaching")),
      group: String(issue.assignment?.group_name ?? t("studio.group")),
      teacher: String(issue.assignment?.teacher_name ?? t("studio.teacher")),
      time,
    };
  };
  const issueMessage = (issue: PlacementIssue) => {
    const reason = issueSummary(issue);
    const details = issueDetails(issue);
    return details ? t("conflict.lesson", { reason, ...details }) : reason;
  };
  const adviceMessage = (code: ReturnType<typeof placementAdvice>[number]) =>
    t(`placement.advice.${code}`);
  return { issueSummary, issueDetails, issueMessage, adviceMessage };
}
