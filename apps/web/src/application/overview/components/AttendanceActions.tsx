import type { usePersonalDay } from "../hooks/usePersonalDay";

import { ButtonLink, Skeleton, useTranslation } from "@bod/core";

import { useModuleLink } from "../../hooks/useModuleLink";

// odkaz na omlouvani ukaz az po nacteni dochazky vybraneho ditete
export function AttendanceActions({ model }: { model: ReturnType<typeof usePersonalDay> }) {
  const link = useModuleLink();
  const { t } = useTranslation("overview");
  const { attendance, available, requestEnabled, studentQuery, parent } = model;
  if (!requestEnabled) return null;
  if (attendance.isPending) return parent ? <Skeleton variant="control" /> : null;
  if (attendance.isSuccess && available > 0) {
    const action = (
      <ButtonLink variant="primary" href={link("classbook", `view=attendance&${studentQuery}`)}>
        {t("attendance.excuse", { count: available })}
      </ButtonLink>
    );
    return parent ? action : <div className="page-actions">{action}</div>;
  }
  return parent ? (
    <ButtonLink variant="secondary" href={link("classbook", `view=excuses&${studentQuery}`)}>
      {t("attendance.requests")}
    </ButtonLink>
  ) : null;
}
