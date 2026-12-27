import { DateText, NavigationLink, useTranslation } from "@bod/core";

import { useModuleLink } from "../../hooks/useModuleLink";
import { useExcuseTasks } from "../hooks/useExcuseTasks";
import { OverviewRow } from "./OverviewList";
import { TaskPanel } from "./TaskPanel";

type ExcuseModel = ReturnType<typeof useExcuseTasks>;

export function ExcuseTasks({ collapsible = false }: { collapsible?: boolean }) {
  const model = useExcuseTasks();
  return <ExcusePanel {...model} collapsible={collapsible} />;
}

export function ExcusePanel({
  state,
  retry,
  collapsible,
}: {
  state: ExcuseModel["state"];
  retry: () => unknown;
  collapsible: boolean;
}) {
  const link = useModuleLink();
  const { t } = useTranslation("overview");
  const count = state.status === "ready" ? state.data.length : undefined;
  return (
    <TaskPanel
      collapsible={collapsible}
      title={
        collapsible && count !== undefined ? t("attendance.pending", { count }) : t("excuses.title")
      }
      description={!collapsible && count ? t("excuses.count", { count }) : undefined}
      href={link("classbook", "view=decide")}
      linkLabel={t("excuses.all")}
      state={state}
      retry={retry}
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
            <NavigationLink
              aria-label={t("excuses.review", { name: item.student_name })}
              href={link("classbook", `view=decide&request=${encodeURIComponent(item.id)}`)}
            >
              {t("excuses.open")}
            </NavigationLink>
          }
        />
      )}
    </TaskPanel>
  );
}
