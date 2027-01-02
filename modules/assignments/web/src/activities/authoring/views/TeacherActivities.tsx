import type { ActivityRead } from "@bod/api-client";

import {
  Checkbox,
  ChoiceGroup,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Panel,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { ListChecks } from "lucide-react";
import { useState } from "react";

import { AssignmentDialog } from "../../../workspace/views/AssignmentDialog";
import { activityQueries } from "../../api";
import { ActivityHeader } from "../../views/ActivityHeader";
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
  return (
    <Panel stack>
      <ActivityDialog selected={selected} select={select} onLive={onLive} />
      <Panel stack>
        <ActivityHeader
          title={t("author.title")}
          description={t("author.titleHint")}
          createLabel={t("author.create")}
          create={canCreate ? () => select("new") : undefined}
          busy={catalog.isFetching}
          refresh={() => {
            void catalog.refetch();
          }}
        >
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
        </ActivityHeader>
      </Panel>
      {catalog.isPending ? (
        <LoadingState />
      ) : catalog.error ? (
        <ErrorState error={catalog.error} onRetry={() => catalog.refetch()} />
      ) : catalog.data.length ? (
        <ActivityLibrary rows={catalog.data} onOpen={select} teacher />
      ) : (
        <EmptyState
          icon={<ListChecks size={32} />}
          title={t(status === "all" ? "author.empty" : "author.noMatches")}
          action={
            status !== "all" && (
              <NavigationButton size="default" onClick={() => setStatus("all")}>
                {t("author.resetStatus")}
              </NavigationButton>
            )
          }
          description={canCreate && status === "all" ? t("author.emptyHint") : undefined}
        />
      )}
    </Panel>
  );
}

export function ActivityDialog({
  selected,
  select,
  onLive,
  initialMode,
}: {
  selected: string;
  select: ReturnType<typeof useQueryValue>[1];
  onLive: (id: string) => void;
  initialMode?: ActivityRead["delivery_mode"];
}) {
  const { t } = useTranslation("assignments");
  const canCreate = usePermissions()("activities.write");
  const detail = useQuery(activityQueries.teacher(selected === "new" ? "" : selected));
  const saved = (activity: ActivityRead) =>
    select(activity.id, {}, { replace: selected === "new" });
  const close = () => select("");
  return (
    <>
      {selected === "new" && canCreate ? (
        <ActivityBuilder initialMode={initialMode} onClose={close} onSaved={saved} />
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
    </>
  );
}
