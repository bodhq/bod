import { RelatedRecords } from "@bod/core";

import { RoomStudio } from "../components/RoomStudio";
import { RoomTransfers } from "../components/RoomTransfers";
import "../rooms.css";
import { RoomsWorkspace } from "./RoomsWorkspace";

export function RoomsView() {
  return (
    <RoomsWorkspace
      renderResource={(resource) => {
        if (resource.id === "buildings")
          return (
            <RelatedRecords
              resourceId="buildings"
              sections={[
                { id: "building_floors", parentField: "building_id", createLabel: "Nové patro" },
              ]}
            />
          );
        if (resource.id === "rooms") return <RoomStudio />;
        if (resource.id === "room_distance_models") return <RoomTransfers />;
      }}
    />
  );
}
