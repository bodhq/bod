import type { ReactNode } from "react";

import { ModuleLayout, type ResourceDefinition, ResourceWorkspace } from "@bod/core";

export function RoomsWorkspace({
  renderResource,
}: {
  renderResource: (resource: ResourceDefinition) => ReactNode | undefined;
}) {
  return (
    <ModuleLayout title="Prostory">
      <ResourceWorkspace
        module="rooms"
        labels={{ room_distance_models: "Přesuny" }}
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
