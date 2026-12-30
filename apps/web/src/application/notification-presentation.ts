import { i18n, isSchoolDate, type NotificationPresentation } from "@bod/core";
import {
  BookOpen,
  CalendarDays,
  ClipboardList,
  GraduationCap,
  MessagesSquare,
  NotebookPen,
} from "lucide-react";

import { type ModuleTarget, moduleLink } from "./module-links";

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

function category(eventType: string) {
  const area = eventType.split(".")[0];
  if (area === "activities" || area === "assignments")
    return { icon: NotebookPen, labelKey: "application:notification.tasks" } as const;
  if (area === "timetable" || area === "classbook")
    return { icon: BookOpen, labelKey: "application:notification.teaching" } as const;
  if (area === "school")
    return { icon: GraduationCap, labelKey: "application:notification.school" } as const;
  if (area === "calendar")
    return { icon: CalendarDays, labelKey: "application:notification.calendar" } as const;
  if (area === "forms")
    return { icon: ClipboardList, labelKey: "application:notification.forms" } as const;
  if (area === "communication")
    return { icon: MessagesSquare, labelKey: "application:notification.messages" } as const;
  return undefined;
}

export function notificationPresentation(
  available: readonly ModuleTarget[],
): NotificationPresentation {
  return {
    icon: (eventType) => category(eventType)?.icon,
    group: (eventType) => {
      const group = category(eventType);
      return group && i18n.t(group.labelKey);
    },
    title: (eventType) => {
      const key = eventKeys[eventType as keyof typeof eventKeys];
      return key ? i18n.t(`application:notification.${key}`) : i18n.t("core:notifications.generic");
    },
    href: (type, id, parameters = {}, eventType) => {
      const link = (module: string, query?: string) => moduleLink(available, module, query);
      const identity = encodeURIComponent(id);
      if (type === "school_identity_requests") return link("school");
      if (type === "communication_teams")
        return link("communication", `pane=teams&team=${identity}`);
      if (type === "activity_versions")
        return link("assignments", `assignmentArea=quizzes&activity=${identity}`);
      if (type === "absence_excuse_requests") {
        const view = eventType === "classbook.excuse_decided" ? "excuses" : "decide";
        return link("classbook", `view=${view}&request=${identity}`);
      }
      if (type === "attendance_records") return link("classbook", "view=attendance");
      if (
        type === "lesson_occurrences" &&
        typeof parameters.scheduled_date === "string" &&
        isSchoolDate(parameters.scheduled_date)
      )
        return link("timetable", `scheduleView=day&den=${parameters.scheduled_date}`);
      if (type === "form_versions" || type === "form_version")
        return link("forms", `form=${identity}`);
      if (type === "school_assignments" || type === "assignment")
        return link("assignments", `assignment=${identity}`);
      if (
        (type === "assignment_submissions" || type === "assignment_attempts") &&
        typeof parameters.assignment_id === "string"
      )
        return link("assignments", `assignment=${encodeURIComponent(parameters.assignment_id)}`);
      if (type === "messages" && typeof parameters.conversation_id === "string")
        return link(
          "communication",
          `conversation=${encodeURIComponent(parameters.conversation_id)}&message=${identity}`,
        );
      return undefined;
    },
  };
}
