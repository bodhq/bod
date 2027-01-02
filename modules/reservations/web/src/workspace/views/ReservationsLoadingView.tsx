import {
  LoadingState,
  ModuleLayout,
  Panel,
  PanelHeader,
  Stack,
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
      {view === "series" ? (
        <Panel stack>
          <PanelHeader
            variant="page"
            title={t("booking.series")}
            description={t("booking.seriesHint")}
          />
          <LoadingState layout="list" />
        </Panel>
      ) : view === "mine" ? (
        <Panel stack>
          <PanelHeader variant="page" title={listTitle} />
          <LoadingState layout="list" />
        </Panel>
      ) : (
        <Stack>
          <ResourceCatalogHeader showFilters />
          <ul className="ui-catalog booking-catalog">
            <PendingResource />
            <PendingResource />
            <PendingResource />
          </ul>
        </Stack>
      )}
    </ModuleLayout>
  );
}
