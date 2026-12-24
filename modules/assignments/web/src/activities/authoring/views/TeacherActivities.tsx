import type { ActivityRead } from "@bod/api-client";

import {
  Button,
  Checkbox,
  ChoiceGroup,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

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
  const manager = can("activities.manage");
  const catalog = useQuery({
    ...activityQueries.catalog(
      !manager || !school,
      archived,
      status === "all" ? undefined : status,
    ),
    enabled: !selected,
  });
  const detail = useQuery(activityQueries.teacher(selected === "new" ? "" : selected));
  const saved = (activity: ActivityRead) => select(activity.id);
  const close = () => select("");
  if (selected === "new") return <ActivityBuilder onClose={close} onSaved={saved} />;
  if (selected) {
    if (detail.data && !detail.error)
      return (
        <ActivityDetail
          key={detail.data.id}
          activity={detail.data}
          onChanged={saved}
          onClose={close}
          onLive={onLive}
        />
      );
    return (
      <Panel className="ui-stack">
        <div className="page-actions">
          <NavigationButton size="default" onClick={close}>
            {t("back")}
          </NavigationButton>
        </div>
        {detail.error ? (
          <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
        ) : (
          <LoadingState layout="detail" />
        )}
      </Panel>
    );
  }
  return (
    <Panel className="ui-stack">
      <PanelHeader
        variant="page"
        title={t("author.title")}
        actions={<Button onClick={() => select("new")}>{t("author.create")}</Button>}
      />
      <div className="page-actions">
        <ChoiceGroup<"all" | "draft" | "published">
          variant="filter"
          layout="wrap"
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
      </div>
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
