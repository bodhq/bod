import {
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { activityQueries } from "../../api";
import { ActivityLibrary } from "../../views/ActivityLibrary";
import { StudentActivity } from "./StudentActivity";

export function StudentActivities() {
  const { t } = useTranslation("assignments");
  const query = useQuery(activityQueries.student());
  const [selected, select] = useQueryValue("activity");

  if (query.isPending)
    return (
      <Panel>
        <LoadingState />
      </Panel>
    );
  if (query.error)
    return (
      <Panel>
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      </Panel>
    );
  const rows = query.data;
  const row = rows.find((item) => item.id === selected);
  if (row) return <StudentActivity key={row.id} activity={row} onClose={() => select("")} />;
  if (selected)
    return (
      <Panel>
        <EmptyState
          title={t("activity.unavailable")}
          action={
            <NavigationButton size="default" onClick={() => select("")}>
              {t("back")}
            </NavigationButton>
          }
        />
      </Panel>
    );

  return (
    <Panel className="ui-stack">
      <PanelHeader
        variant="page"
        title={t("activity.quizzes")}
        description={t("activity.listHint")}
      />
      {!rows.length ? (
        <EmptyState title={t("activity.empty")} />
      ) : (
        <ActivityLibrary rows={rows} onOpen={select} />
      )}{" "}
    </Panel>
  );
}
