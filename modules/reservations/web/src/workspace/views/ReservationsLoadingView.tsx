import {
  LoadingState,
  ModuleLayout,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";

import { PendingResource } from "../components/PendingResource";
import { ReservationNavigation } from "../components/ReservationNavigation";
import { ResourceCatalogHeader } from "../components/ResourceCatalogHeader";

export function ReservationsLoadingView() {
  const { t } = useTranslation("reservations");
  const can = usePermissions();
  const [view, setView] = useQueryValue("bookingView", "resources");
  const listTitle = t(can("reservations.manage") ? "allReservations" : "myReservations");
  return (
    <ModuleLayout
      title={t("pageTitle")}
      navigation={<ReservationNavigation view={view} listTitle={listTitle} onChange={setView} />}
    >
      {view === "series" || view === "mine" ? (
        <LoadingState />
      ) : (
        <div className="ui-stack">
          <ResourceCatalogHeader showFilters />
          <ul className="booking-catalog">
            <PendingResource />
            <PendingResource />
            <PendingResource />
          </ul>
        </div>
      )}
    </ModuleLayout>
  );
}
