import { ListWorkspaceLoading, useTranslation } from "@bod/core";
export function CalendarLoadingView() {
  const { t } = useTranslation("calendar");
  return <ListWorkspaceLoading title={t("pageTitle")} />;
}
