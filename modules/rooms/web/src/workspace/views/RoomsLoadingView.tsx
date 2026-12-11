import { LoadingState, ResourceLoading } from "@bod/core";

import { RoomsWorkspace } from "./RoomsWorkspace";

export function RoomsLoadingView() {
  return (
    <RoomsWorkspace
      renderResource={(resource) =>
        resource.id === "rooms" ? (
          <LoadingState layout="canvas" />
        ) : (
          <ResourceLoading resource={resource} />
        )
      }
    />
  );
}
