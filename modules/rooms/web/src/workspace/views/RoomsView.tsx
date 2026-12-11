import {
  i18n as moduleI18n,
  RelatedRecords,
  useTranslation as useModuleTranslation,
} from "@bod/core";

import { RoomStudio } from "../../inventory/RoomStudio";
import "../../inventory/styles.css";
import { RoomTransfers } from "../../transfers/components/RoomTransfers";
import { RoomsWorkspace } from "./RoomsWorkspace";

export function RoomsView() {
  useModuleTranslation("rooms");
  return (
    <RoomsWorkspace
      renderResource={(resource) => {
        if (resource.id === "buildings")
          return (
            <RelatedRecords
              resourceId="buildings"
              sections={[
                {
                  id: "building_floors",
                  parentField: "building_id",
                  createLabel: moduleI18n.t("rooms:copy.newFloor"),
                },
              ]}
            />
          );
        if (resource.id === "rooms") return <RoomStudio />;
        if (resource.id === "room_distance_models") return <RoomTransfers />;
      }}
    />
  );
}
