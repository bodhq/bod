import type { WorkOverview } from "@bod/api-client";
import type { NotificationPresentation } from "@bod/core";

import {
  ButtonLink,
  DateText,
  queryContent,
  request,
  useExtension,
  useSchoolDay,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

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
  const presentation = useExtension<NotificationPresentation>("notifications.presentation");
  const query = useQuery({
    queryKey: ["notifications", "work"],
    queryFn: ({ signal }) => request<WorkOverview>("GET", "/api/v1/notifications/work", { signal }),
  });
  const items = (query.data?.providers ?? [])
    .flatMap((provider) =>
      provider.items.flatMap((item) => {
        const href = presentation?.href(item.source_type, item.source_id);
        return href ? [{ ...item, href }] : [];
      }),
    )
    .sort(
      (a, b) =>
        Number(b.action_available) - Number(a.action_available) ||
        Date.parse(a.due_at) - Date.parse(b.due_at),
    );
  if (hideEmpty && query.isSuccess && !items.length) return null;
  return (
    <TaskPanel
      title={t("work.title")}
      description={parent ? t("work.account") : undefined}
      href="/app/notifications?tab=work"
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
                <ValueText tone="warning">{t("work.overdue")}</ValueText>
              )}
              {item.state === "returned" && <ValueText>{t("work.returned")}</ValueText>}
            </>
          }
          action={
            <ButtonLink variant="secondary" href={item.href}>
              {t(item.action_available ? "work.respond" : "work.open")}
            </ButtonLink>
          }
        />
      )}
    </TaskPanel>
  );
}
