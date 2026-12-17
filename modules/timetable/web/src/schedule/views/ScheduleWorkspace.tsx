import { EmptyState, useTranslation } from "@bod/core";

import { ScheduleBoard } from "../components/ScheduleBoard";
import { useScheduleWorkspace } from "../hooks/useScheduleWorkspace";

export function ScheduleWorkspace() {
  const { t } = useTranslation("timetable");
  const model = useScheduleWorkspace();
  if (model.parent && !model.can("profile.self.read"))
    return <EmptyState title={t("board.childAccess")} />;
  if (!model.can("timetable.read"))
    return (
      <EmptyState title={t("copy.youDoNotHaveAccessToThe")}>
        {t("copy.draftManagementIsAvailableSeparatelyAccordingTo")}
      </EmptyState>
    );
  return (
    <ScheduleBoard
      key={[
        model.user?.id,
        model.user?.active_context,
        model.user?.active_role,
        model.student,
      ].join(":")}
      model={model}
    />
  );
}
