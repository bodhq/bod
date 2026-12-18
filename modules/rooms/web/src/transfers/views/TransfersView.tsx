import { SubNavigation, useSearchParams, useTranslation } from "@bod/core";
import { ChartNoAxesColumn, Clock, Route } from "lucide-react";
import { useState } from "react";

import { RoomTransfers } from "../components/RoomTransfers";
import { TransferTimes } from "../verified/views/TransferTimes";

export function TransfersView() {
  const { t } = useTranslation("rooms");
  const [setup, setSetup] = useState<"new" | "existing" | null>(null);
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
    <div className="ui-stack">
      {(view === "times" || !setup) && (
        <SubNavigation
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
      )}
      {view === "times" ? (
        <TransferTimes />
      ) : (
        <RoomTransfers overview={view !== "relative"} setup={setup} setSetup={setSetup} />
      )}
    </div>
  );
}
