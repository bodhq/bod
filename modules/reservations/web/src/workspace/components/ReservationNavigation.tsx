import { useTranslation, ViewSwitcher } from "@bod/core";
import { CalendarCheck, CalendarRange, Package } from "lucide-react";

// stejne zalozky a aktivni pohled pred nactenim dat i po nem.
export function ReservationNavigation({
  view,
  listTitle,
  onChange,
}: {
  view: string;
  listTitle: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation("reservations");
  return (
    <ViewSwitcher
      label={t("pageTitle")}
      items={[
        { id: "resources", title: t("chooseResource"), icon: Package },
        { id: "mine", title: listTitle, icon: CalendarCheck },
        { id: "series", title: t("booking.series"), icon: CalendarRange },
      ]}
      value={view === "series" ? "series" : view === "mine" ? "mine" : "resources"}
      onChange={onChange}
    />
  );
}
