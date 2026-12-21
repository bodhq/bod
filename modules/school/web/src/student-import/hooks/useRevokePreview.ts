import type { ImportPreview } from "@bod/api-client";

import { useConfirm, useDomainCommand, useTranslation, workspaceKey } from "@bod/core";
import { useQueryClient } from "@tanstack/react-query";

import { studentImportApi } from "../api";

export function useRevokePreview(plan: ImportPreview | undefined | null) {
  const confirm = useConfirm();
  const command = useDomainCommand("import-revocation");
  const client = useQueryClient();
  const { t } = useTranslation("school");
  if (plan?.status !== "preview") return;

  const { id, revision } = plan;
  return () =>
    confirm({
      title: t("import.revokeTitle"),
      description: t("import.revokeDescription"),
      confirmLabel: t("import.revoke"),
      destructive: true,
      onConfirm: async () => {
        try {
          if (!(Date.parse(plan.expires_at) > Date.now())) throw new Error(t("import.past"));
          await command.mutateAsync({
            key: [id],
            body: { expected_revision: revision },
            execute: async (command_id) => {
              const result = await studentImportApi.revoke(id, {
                command_id,
                expected_revision: revision,
              });
              if (result.id !== id || result.status !== "revoked")
                throw new Error(t("import.changedReview"));
            },
          });
        } finally {
          // i po ztrate odpovedi musime pred dalsim zapisem znat skutecny stav
          await Promise.all([
            client.invalidateQueries({ queryKey: [...workspaceKey, "school", "import"] }),
            client.invalidateQueries({ queryKey: [...workspaceKey, "import-summary", id] }),
            client.invalidateQueries({ queryKey: [...workspaceKey, "recent-imports"] }),
          ]);
        }
      },
    });
}
