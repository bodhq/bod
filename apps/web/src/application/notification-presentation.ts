import { i18n, isSchoolDate, type NotificationPresentation } from "@bod/core";

const eventKeys = {
  "school.correction_updated": "correctionUpdated",
  "timetable.lesson_changed": "lessonChanged",
  "classbook.excuse_submitted": "excuseSubmitted",
  "classbook.excuse_decided": "excuseDecided",
  "forms.published": "formPublished",
  "forms.closed": "formClosed",
  "forms.deadline_extended": "formExtended",
  "forms.archived": "formArchived",
  "classbook.absence_reminder": "absenceReminder",
  "communication.announcement": "announcement",
  "communication.direct": "directMessage",
  "communication.team_invited": "teamInvitation",
  "communication.thread_reply": "threadReply",
  "communication.mentioned": "mentioned",
  "assignments.published": "assignmentPublished",
  "assignments.updated": "assignmentUpdated",
  "assignments.withdrawn": "assignmentWithdrawn",
  "assignments.archived": "assignmentArchived",
  "assignments.returned": "assignmentReturned",
  "assignments.feedback": "assignmentFeedback",
  "activities.published": "activityPublished",
  "calendar.event_created": "eventCreated",
  "calendar.event_published": "eventPublished",
  "calendar.event_changed": "eventChanged",
  "calendar.event_cancelled": "eventCancelled",
  "calendar.audience_removed": "eventAudienceRemoved",
  "calendar.occurrence_changed": "eventOccurrenceChanged",
} as const;

export function notificationPresentation(available: Set<string>): NotificationPresentation {
  return {
    group: (eventType) => {
      const area = eventType.split(".")[0];
      if (area === "activities" || area === "assignments")
        return i18n.t("application:notification.tasks");
      if (area === "timetable" || area === "classbook")
        return i18n.t("application:notification.teaching");
      if (area === "school") return i18n.t("application:notification.school");
      if (area === "calendar") return i18n.t("application:notification.calendar");
      if (area === "forms") return i18n.t("application:notification.forms");
      if (area === "communication") return i18n.t("application:notification.messages");
      return undefined;
    },
    title: (eventType) => {
      const key = eventKeys[eventType as keyof typeof eventKeys];
      return key ? i18n.t(`application:notification.${key}`) : i18n.t("core:notifications.generic");
    },
    href: (type, id, parameters = {}, eventType) => {
      const identity = encodeURIComponent(id);
      if (type === "school_identity_requests" && available.has("school")) return "/app/school";
      if (type === "communication_teams" && available.has("communication"))
        return `/app/communication?pane=teams&team=${identity}`;
      if (type === "activity_versions" && available.has("assignments"))
        return `/app/assignments?assignmentArea=quizzes&activity=${identity}`;
      if (type === "absence_excuse_requests" && available.has("classbook")) {
        const view = eventType === "classbook.excuse_decided" ? "excuses" : "decide";
        return `/app/classbook?view=${view}&request=${identity}`;
      }
      if (type === "attendance_records" && available.has("classbook"))
        return "/app/classbook?view=attendance";
      if (
        type === "lesson_occurrences" &&
        available.has("timetable") &&
        typeof parameters.scheduled_date === "string" &&
        isSchoolDate(parameters.scheduled_date)
      )
        return `/app/timetable?scheduleView=day&den=${parameters.scheduled_date}`;
      if ((type === "form_versions" || type === "form_version") && available.has("forms"))
        return `/app/forms?form=${identity}`;
      if ((type === "school_assignments" || type === "assignment") && available.has("assignments"))
        return `/app/assignments?assignment=${identity}`;
      if (
        (type === "assignment_submissions" || type === "assignment_attempts") &&
        typeof parameters.assignment_id === "string" &&
        available.has("assignments")
      )
        return `/app/assignments?assignment=${encodeURIComponent(parameters.assignment_id)}`;
      if (
        type === "messages" &&
        typeof parameters.conversation_id === "string" &&
        available.has("communication")
      )
        return `/app/communication?conversation=${encodeURIComponent(parameters.conversation_id)}&message=${identity}`;
      return undefined;
    },
  };
}
