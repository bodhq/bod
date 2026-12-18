import type { MessageView } from "@bod/api-client";

export function eventLabel(
  message?: Pick<MessageView, "kind" | "event_code" | "system_event_pristine"> | null,
) {
  if (message?.kind !== "system_post" || !message.system_event_pristine) return;
  switch (message.event_code?.split(":")[0]) {
    case "assignment_published":
      return "references.newAssignment";
    case "form_version_published":
      return "references.newForm";
    case "activity_version_published":
      return "references.newActivity";
    case "lesson_changed":
      return "references.lessonChanged";
    default:
      return "references.schoolNotice";
  }
}
