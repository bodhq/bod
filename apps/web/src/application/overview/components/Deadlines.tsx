import {
  accountPaths,
  Badge,
  DateText,
  NavigationLink,
  queryContent,
  useSchoolDay,
  useTranslation,
  useWorkOverview,
  ValueText,
} from "@bod/core";

import { OverviewRow } from "./OverviewList";
import { TaskPanel } from "./TaskPanel";

export function Deadlines({
  parent = false,
  hideEmpty = false,
}: {
  parent?: boolean;
  hideEmpty?: boolean;
}) {
  const { t } = useTranslation("overview");
  const { now } = useSchoolDay();
  const { work: query, href } = useWorkOverview();
  const items = (query.data?.providers ?? [])
    .flatMap((provider) => provider.items.map((item) => ({ ...item, href: href(item) })))
    .sort(
      (a, b) =>
        Number(b.action_available) - Number(a.action_available) ||
        Date.parse(a.due_at) - Date.parse(b.due_at),
    );
  if (hideEmpty && query.isSuccess && !items.length) return null;
  return (
    <TaskPanel
      title={t(parent ? "work.account" : "work.title")}
      href={`${accountPaths.notifications}?tab=work`}
      linkLabel={t("work.all")}
      state={queryContent(query, () => items)}
      retry={query.refetch}
      empty={t("work.empty")}
      getKey={(item) => `${item.source_type}:${item.source_id}`}
    >
      {(item) => (
        <OverviewRow
          title={item.title}
          detail={
            <>
              <span>{t(item.source_type === "assignment" ? "work.assignment" : "work.form")}</span>
              <DateText value={item.due_at} includeTime />
              {now != null && Date.parse(item.due_at) < now && (
                <Badge kind="status" tone="warning">
                  {t("work.overdue")}
                </Badge>
              )}
              {item.state === "returned" && <ValueText>{t("work.returned")}</ValueText>}
            </>
          }
          action={
            item.href && (
              <NavigationLink href={item.href}>
                {t(item.action_available ? "work.respond" : "work.open")}
              </NavigationLink>
            )
          }
        />
      )}
    </TaskPanel>
  );
}
