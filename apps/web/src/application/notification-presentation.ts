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

// NotificationRead exposes an open parameters map. Each emitting module owns its identity field.
function fromSource(source: string, identity: string | null, ...others: [string, string][]) {
  const identities = new Map<string, string | null>([[source, identity], ...others]);
  return <T extends string>(titleKey: T) => ({ titleKey, identities });
}

const schoolIdentityRequests = fromSource("school_identity_requests", null);
const lessonChanges = fromSource("lesson_occurrences", "lesson_occurrence_id", [
  "timetable_extra_lessons",
  "extra_lesson_id",
]);
const absenceExcuseRequests = fromSource("absence_excuse_requests", "request_id");
const formVersions = fromSource("form_versions", "version_id");
const attendanceRecords = fromSource("attendance_records", "attendance_record_id");
const messages = fromSource("messages", "message_id");
const communicationTeams = fromSource("communication_teams", "team_id");
const schoolAssignments = fromSource("school_assignments", "assignment_id");
const assignmentSubmissions = fromSource("assignment_submissions", "submission_id");
const activityVersions = fromSource("activity_versions", "version_id");
const schoolEvents = fromSource("school_events", "event_id");
const schoolEventOccurrences = fromSource("school_event_occurrences", "occurrence_id");

const events = {
  "school.correction_updated": schoolIdentityRequests("correctionUpdated"),
  "timetable.lesson_changed": lessonChanges("lessonChanged"),
  "classbook.excuse_submitted": absenceExcuseRequests("excuseSubmitted"),
  "classbook.excuse_decided": absenceExcuseRequests("excuseDecided"),
  "forms.published": formVersions("formPublished"),
  "forms.closed": formVersions("formClosed"),
  "forms.deadline_extended": formVersions("formExtended"),
  "forms.archived": formVersions("formArchived"),
  "classbook.absence_reminder": attendanceRecords("absenceReminder"),
  "communication.announcement": messages("announcement"),
  "communication.direct": messages("directMessage"),
  "communication.team_invited": communicationTeams("teamInvitation"),
  "communication.thread_reply": messages("threadReply"),
  "communication.mentioned": messages("mentioned"),
  "assignments.published": schoolAssignments("assignmentPublished"),
  "assignments.updated": schoolAssignments("assignmentUpdated"),
  "assignments.withdrawn": schoolAssignments("assignmentWithdrawn"),
  "assignments.archived": schoolAssignments("assignmentArchived"),
  "assignments.returned": assignmentSubmissions("assignmentReturned"),
  "assignments.feedback": assignmentSubmissions("assignmentFeedback"),
  "activities.published": activityVersions("activityPublished"),
  "calendar.event_created": schoolEvents("eventCreated"),
  "calendar.event_published": schoolEvents("eventPublished"),
  "calendar.event_changed": schoolEvents("eventChanged"),
  "calendar.event_cancelled": schoolEvents("eventCancelled"),
  "calendar.audience_removed": schoolEvents("eventAudienceRemoved"),
  "calendar.occurrence_changed": schoolEventOccurrences("eventOccurrenceChanged"),
};

function eventDefinition(type: string) {
  return Object.hasOwn(events, type) ? events[type as keyof typeof events] : undefined;
}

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
      const key = eventDefinition(eventType)?.titleKey;
      return key ? i18n.t(`application:notification.${key}`) : i18n.t("core:notifications.generic");
    },
    href: (type, id, parameters = {}, eventType) => {
      if (!id.trim()) return undefined;
      // Work items have no event envelope and only carry a source type and an ID.
      if (eventType !== undefined) {
        const key = eventDefinition(eventType)?.identities.get(type);
        if (key === undefined || (key !== null && parameters[key] !== id)) return undefined;
      }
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
        (type === "lesson_occurrences" || type === "timetable_extra_lessons") &&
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
        typeof parameters.assignment_id === "string" &&
        parameters.assignment_id.trim()
      )
        return link("assignments", `assignment=${encodeURIComponent(parameters.assignment_id)}`);
      if (
        type === "messages" &&
        typeof parameters.conversation_id === "string" &&
        parameters.conversation_id.trim()
      )
        return link(
          "communication",
          `conversation=${encodeURIComponent(parameters.conversation_id)}&message=${identity}`,
        );
      return undefined;
    },
  };
}
