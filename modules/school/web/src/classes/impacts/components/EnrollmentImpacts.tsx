import type { EnrollmentTransferPreview, EnrollmentTransferPreviewRequest } from "@bod/api-client";
import type { ComponentType, ReactNode } from "react";

import { useExtension, usePermissions, useTranslation, ViewSwitcher } from "@bod/core";
import { useState } from "react";

export interface EnrollmentImpactProps {
  request: EnrollmentTransferPreviewRequest;
  preview: EnrollmentTransferPreview;
  disabled: boolean;
}

type ImpactView = ComponentType<EnrollmentImpactProps> & {
  canAccess: (can: ReturnType<typeof usePermissions>) => boolean;
};
export function EnrollmentImpacts({
  children,
  ...props
}: EnrollmentImpactProps & { children: ReactNode }) {
  const can = usePermissions();
  const { t } = useTranslation("school");
  const [selected, select] = useState("enrollment");
  const timetable = useExtension<ImpactView>("school.enrollment-impact.timetable");
  const assignments = useExtension<ImpactView>("school.enrollment-impact.assignments");
  const forms = useExtension<ImpactView>("school.enrollment-impact.forms");
  const calendar = useExtension<ImpactView>("school.enrollment-impact.calendar");
  const installed = { timetable, assignments, forms, calendar };
  const views = (["timetable", "assignments", "forms", "calendar"] as const).flatMap((id) => {
    const View = installed[id];
    return View?.canAccess?.(can) ? [{ id, title: t(`agendaImpact.${id}`), View }] : [];
  });
  const Active = views.find((view) => view.id === selected)?.View;
  if (!views.length || props.disabled) return children;
  return (
    <>
      <ViewSwitcher
        label={t("agendaImpact.show")}
        items={[{ id: "enrollment", title: t("agendaImpact.enrollment") }, ...views]}
        value={Active ? selected : "enrollment"}
        onChange={select}
      />
      {Active ? <Active {...props} /> : children}
    </>
  );
}
