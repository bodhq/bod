import type { ActivityRead } from "@bod/api-client";

import {
  Checkbox,
  ChoiceGroup,
  CreateButton,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  PanelToolbar,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { AssignmentDialog } from "../../../workspace/views/AssignmentDialog";
import { activityQueries } from "../../api";
import { ActivityLibrary } from "../../views/ActivityLibrary";
import { ActivityBuilder } from "./ActivityBuilder";
import { ActivityDetail } from "./ActivityDetail";

export function TeacherActivities({ onLive }: { onLive: (id: string) => void }) {
  const { t } = useTranslation("assignments");
  const can = usePermissions();
  const [selected, select] = useQueryValue("activity");
  const [status, setStatus] = useState<"draft" | "published" | "all">("all");
  const [archived, setArchived] = useState(false);
  const [school, setSchool] = useState(false);
  const canCreate = can("activities.write");
  const manager = can("activities.manage");
  const catalog = useQuery(
    activityQueries.catalog(!manager || !school, archived, status === "all" ? undefined : status),
  );
  const detail = useQuery(activityQueries.teacher(selected === "new" ? "" : selected));
  const saved = (activity: ActivityRead) =>
    select(activity.id, {}, { replace: selected === "new" });
  const close = () => select("");
  return (
    <Panel stack>
      {selected === "new" && canCreate ? (
        <ActivityBuilder onClose={close} onSaved={saved} />
      ) : selected && selected !== "new" ? (
        <AssignmentDialog wide title={detail.data?.title || t("author.title")} onClose={close}>
          {detail.error ? (
            <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
          ) : detail.data ? (
            <ActivityDetail
              key={detail.data.id}
              activity={detail.data}
              onChanged={saved}
              onClose={close}
              onLive={onLive}
            />
          ) : (
            <LoadingState layout="detail" />
          )}
        </AssignmentDialog>
      ) : null}
      <PanelHeader
        variant="page"
        title={t("author.title")}
        actions={
          canCreate && (
            <CreateButton onClick={() => select("new")}>{t("author.create")}</CreateButton>
          )
        }
      />
      <PanelToolbar>
        <ChoiceGroup<"all" | "draft" | "published">
          variant="filter"
          layout="grid"
          label={t("status")}
          value={status}
          onChange={setStatus}
          options={[
            { value: "all", label: t("author.all") },
            { value: "draft", label: t("draft") },
            { value: "published", label: t("published") },
          ]}
        />
        <Checkbox
          label={t("author.withArchived")}
          checked={archived}
          onChange={(e) => setArchived(e.target.checked)}
        />
        {manager && (
          <Checkbox
            label={t("author.school")}
            checked={school}
            onChange={(e) => setSchool(e.target.checked)}
          />
        )}
      </PanelToolbar>
      {catalog.isPending ? (
        <LoadingState />
      ) : catalog.error ? (
        <ErrorState error={catalog.error} onRetry={() => catalog.refetch()} />
      ) : catalog.data.length ? (
        <ActivityLibrary rows={catalog.data} onOpen={select} teacher />
      ) : (
        <EmptyState title={t("author.noMatches")} />
      )}
    </Panel>
  );
}
