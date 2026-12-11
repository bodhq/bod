import { i18n, type NotificationPresentation } from "@bod/core";

const eventKeys = {
  "timetable.lesson_changed": "lessonChanged",
  "classbook.excuse_submitted": "excuseSubmitted",
  "classbook.excuse_decided": "excuseDecided",
  "forms.published": "formPublished",
  "forms.closed": "formClosed",
  "forms.deadline_extended": "formExtended",
  "forms.archived": "formArchived",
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
    title: (eventType) => {
      const key = eventKeys[eventType as keyof typeof eventKeys];
      return key ? i18n.t(`application:notification.${key}`) : i18n.t("core:notifications.generic");
    },
    href: (type, id, parameters = {}) => {
      const identity = encodeURIComponent(id);
      if (type === "form_versions" && available.has("forms")) return `/app/forms?form=${identity}`;
      if (type === "school_assignments" && available.has("assignments"))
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
        return `/app/communication?conversation=${encodeURIComponent(parameters.conversation_id)}`;
      return undefined;
    },
  };
}
