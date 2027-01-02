import type { ReactNode } from "react";

import {
  ModuleLayout,
  i18n as moduleI18n,
  type ResourceDefinition,
  ResourceWorkspace,
  useTranslation as useModuleTranslation,
} from "@bod/core";

// pro oblast uceben, rozsah budovy predej seznamu mistnosti.
export function RoomsWorkspace({
  renderResource,
}: {
  renderResource: (resource: ResourceDefinition) => ReactNode | undefined;
}) {
  useModuleTranslation("rooms");
  return (
    <ModuleLayout title={moduleI18n.t("rooms:copy.spaces")}>
      <ResourceWorkspace
        module="rooms"
        labels={{ room_distance_models: moduleI18n.t("rooms:copy.transfers") }}
        aliases={{
          room_types: "rooms",
          room_unavailability: "rooms",
          group_home_rooms: "rooms",
          room_connections: "room_distance_models",
          building_floors: "buildings",
        }}
        resourceIds={["rooms", "buildings", "room_distance_models"]}
        renderResource={renderResource}
      />
    </ModuleLayout>
  );
}
