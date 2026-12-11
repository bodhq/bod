import { workspaceKey } from "@bod/core";

export const roomKeys = {
  rooms: [...workspaceKey, "rooms", "directory"],
  layouts: [...workspaceKey, "rooms", "building-layouts"],
  models: [...workspaceKey, "rooms", "distance-models"],
  connections: [...workspaceKey, "rooms", "connections"],
};
