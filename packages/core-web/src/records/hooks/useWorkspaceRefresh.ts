import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { workspaceKey } from "../api";

export function useWorkspaceRefresh() {
  const client = useQueryClient();
  return useCallback(() => client.invalidateQueries({ queryKey: workspaceKey }), [client]);
}
