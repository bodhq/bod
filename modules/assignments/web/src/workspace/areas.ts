import { i18n } from "@bod/core";
import { ClipboardList, Radio, Sparkles } from "lucide-react";

export function assignmentAreas(can: (permission: string) => boolean, student: boolean) {
  const canHost = can("activities.write") || can("activities.manage");

  const items = [
    ...(["assignments.read", "assignments.write", "assignments.submit", "assignments.manage"].some(
      can,
    )
      ? [{ id: "assignments", title: i18n.t("assignments:pageTitle"), icon: ClipboardList }]
      : []),
    ...((student && can("activities.read")) || canHost
      ? [
          {
            id: "quizzes",
            title: i18n.t(canHost ? "assignments:author.title" : "assignments:activity.quizzes"),
            icon: Sparkles,
          },
        ]
      : []),
    ...((student && can("activities.respond")) || canHost
      ? [{ id: "live", title: i18n.t("assignments:activity.live"), icon: Radio }]
      : []),
  ];
  return { items, canHost };
}
