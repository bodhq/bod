import type { AbsenceNotice, CloseNotice } from "@bod/api-client";

import { useDomainCommand } from "@bod/core";
export function useNoticeActions() {
  const command = useDomainCommand("module-records");
  return {
    ...command,
    announce: (body: Omit<AbsenceNotice, "command_id">) =>
      command.mutateAsync({ path: "/api/v1/classbook/absence-notices", body }),
    close: (id: string, body: Omit<CloseNotice, "command_id">) =>
      command.mutateAsync({ path: `/api/v1/classbook/absence-notices/${id}/close`, body }),
  };
}
