import { useAuthUser, usePermissions, useQueryValue, useTranslation } from "@bod/core";
import { ClipboardList, Radio, Sparkles } from "lucide-react";

// stejna dostupnost zalozek pri nacitani i po otevreni agendy.
export function useAssignmentNavigation() {
  const { t } = useTranslation("assignments");
  const can = usePermissions();
  const user = useAuthUser();
  const student = (user?.active_context ?? user?.active_role) === "student";
  const canHost = can("activities.write") || can("activities.manage");
  const [requested, setArea] = useQueryValue("assignmentArea", "assignments");
  const items = [
    ...(["assignments.read", "assignments.write", "assignments.submit", "assignments.manage"].some(
      can,
    )
      ? [{ id: "assignments", title: t("pageTitle"), icon: ClipboardList }]
      : []),
    ...((student && can("activities.read")) || canHost
      ? [{ id: "quizzes", title: t(canHost ? "author.title" : "activity.quizzes"), icon: Sparkles }]
      : []),
    ...((student && can("activities.respond")) || canHost
      ? [{ id: "live", title: t("activity.live"), icon: Radio }]
      : []),
  ];
  const area = items.some((item) => item.id === requested) ? requested : items[0]?.id;
  return { area, items, canHost, setArea };
}
