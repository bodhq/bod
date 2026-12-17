import { useTranslation as useModuleTranslation } from "@bod/core";

import { BuildingDirectory } from "../../inventory/components/BuildingDirectory";
import "../../inventory/styles.css";
import { RoomStudio } from "../../inventory/views/RoomStudio";
import { TransfersView } from "../../transfers/views/TransfersView";
import { RoomsWorkspace } from "./RoomsWorkspace";

export function RoomsView() {
  useModuleTranslation("rooms");
  return (
    <RoomsWorkspace
      renderResource={(resource) => {
        if (resource.id === "buildings") return <BuildingDirectory />;
        if (resource.id === "rooms") return <RoomStudio />;
        if (resource.id === "room_distance_models") return <TransfersView />;
      }}
    />
  );
}
