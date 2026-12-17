import { ButtonLink, DateText, queryContent, useTranslation } from "@bod/core";

import { useExcuseTasks } from "../hooks/useExcuseTasks";
import { OverviewRow } from "./OverviewList";
import { TaskPanel } from "./TaskPanel";

export function ExcuseTasks({ hideEmpty = false }: { hideEmpty?: boolean }) {
  const { t } = useTranslation("overview");
  const { query, requests } = useExcuseTasks();
  if (hideEmpty && query.isSuccess && !requests.length) return null;
  return (
    <TaskPanel
      title={t("excuses.title")}
      description={
        query.isSuccess && requests.length
          ? t("excuses.count", { count: requests.length })
          : undefined
      }
      href="/app/classbook?view=decide"
      linkLabel={t("excuses.all")}
      state={queryContent(query, () => requests)}
      retry={query.refetch}
      empty={t("excuses.empty")}
      getKey={(item) => item.id}
    >
      {(item) => (
        <OverviewRow
          title={item.student_name}
          detail={
            <>
              <DateText value={item.announced_from ?? item.starts_at} />
              <span>
                {item.pending_count
                  ? t("excuses.lessons", { count: item.pending_count })
                  : t("excuses.notice")}
              </span>
            </>
          }
          action={
            <ButtonLink
              variant="secondary"
              href={`/app/classbook?view=decide&request=${encodeURIComponent(item.id)}`}
            >
              {t("excuses.open")}
            </ButtonLink>
          }
        />
      )}
    </TaskPanel>
  );
}
