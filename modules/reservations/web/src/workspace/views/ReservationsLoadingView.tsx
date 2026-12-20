import { ListWorkspaceLoading, useTranslation } from "@bod/core";
export function ReservationsLoadingView() {
  const { t } = useTranslation("reservations");
  return <ListWorkspaceLoading title={t("pageTitle")} />;
}
