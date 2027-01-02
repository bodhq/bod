import { Stack, SubNavigation, useSearchParams, useTranslation } from "@bod/core";
import { ChartNoAxesColumn, Clock, Route } from "lucide-react";

import { RoomTransfers } from "../components/RoomTransfers";
import { TransferTimes } from "../verified/views/TransferTimes";

export function TransfersView() {
  const { t } = useTranslation("rooms");

  const params = useSearchParams();
  const view =
    params.get("transferView") ??
    (params.has("origin") || params.has("destination")
      ? "times"
      : params.get("evidence") === "room_connections"
        ? "relative"
        : "overview");
  const sections = [
    { id: "overview", title: t("routes.overview"), icon: ChartNoAxesColumn },
    { id: "times", title: t("verified.title"), icon: Clock },
    { id: "relative", title: t("verified.relative"), icon: Route },
  ];
  return (
    <Stack>
      <SubNavigation
        showTitle={false}
        label={t("verified.navigation")}
        items={sections.map(({ id, title, icon }) => {
          const query = new URLSearchParams(params);
          query.set("evidence", "room_distance_models");
          query.delete("origin");
          query.delete("destination");
          query.set("transferView", id);
          return { title, icon, href: `/app/rooms?${query}`, isActive: () => view === id };
        })}
      />
      {view === "times" ? <TransferTimes /> : <RoomTransfers overview={view !== "relative"} />}
    </Stack>
  );
}
