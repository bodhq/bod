import type { Row } from "@bod/core";

import { Button, ErrorState, usePermissions, useRecordCatalog, useTranslation } from "@bod/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { versionQueries } from "../queries";
import { CloneVersionDialog } from "./CloneVersionDialog";

export function CopyPublishedVersion({
  version,
  onComplete,
}: {
  version: Row;
  onComplete: (created: Row) => void;
}) {
  const { t } = useTranslation("timetable");
  const { workflows } = useRecordCatalog();
  const can = usePermissions();
  const client = useQueryClient();
  const workflow = workflows.find(
    (item) => item.id === "clone" && item.resourceId === "timetable_versions",
  );
  // revizi nacteme az pri otevreni, samotnou kopii potvrdi uzivatel v dialogu
  const source = useMutation({
    mutationFn: async () => {
      const current = await client.fetchQuery({
        ...versionQueries.overview(String(version.id)),
        staleTime: 0,
      });
      if (current.version.status !== "published" || current.plan.id !== version.teaching_plan_id)
        throw new Error(t("commands.changed"));
      return current;
    },
  });
  if (!workflow || !can(workflow.permission)) return null;
  return (
    <>
      {/* pri nacitani ponech fokus pro navrat z TaskPage */}
      <Button
        aria-disabled={source.isPending}
        onClick={() => {
          if (!source.isPending) source.mutate();
        }}
      >
        {source.isPending ? t("planner.loading") : workflow.title}
      </Button>
      {source.isError && <ErrorState error={source.error} />}
      {source.data && (
        <CloneVersionDialog
          workflow={workflow}
          version={source.data.version}
          revision={source.data.revision}
          onClose={source.reset}
          onComplete={onComplete}
        />
      )}
    </>
  );
}
