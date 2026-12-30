import type { OverviewModel } from "../hooks/useOverview";

import {
  CountIndicator,
  Dialog,
  ErrorState,
  Link,
  NavigationButton,
  NavigationLink,
  Panel,
  ProgressMeter,
  personIdFor,
  RowActions,
  Skeleton,
  useAuthStore,
  useAuthUser,
  useExtension,
  useSchoolDay,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useModuleLink } from "../../hooks/useModuleLink";
import { moveWidget, period, sources, type Widget } from "./catalog";
import { buckets, type Entry, feedFor, widgetData } from "./data";
import "./widgets.css";

export function WidgetGrid({ model, loading }: { model: OverviewModel; loading?: boolean }) {
  const { t } = useTranslation("overview");
  const { widgets, preferences } = model;
  if (!widgets.length) return null;
  const save = (widgets: Widget[]) => preferences.update({ widgets });
  return (
    <section
      aria-label={t("widget.widgets")}
      className="overview-widgets"
      data-columns={Math.min(3, widgets.length)}
    >
      {widgets.map((widget, index) => {
        const { id, display, wide } = widget;
        const link = model.links.find((item) => item.id === sources[id]);
        if (!link) return null;
        const Icon = link.icon;
        const title = t(`widget.${id}`, { days: widget.days ?? period(id) ?? 7 });
        const patch = (changes: Partial<Widget>) =>
          save(widgets.map((w) => (w.id === id ? { ...w, ...changes } : w)));
        return (
          <Panel
            key={id}
            surface="card"
            stack="compact"
            className={wide ? "overview-widget overview-wide" : "overview-widget"}
          >
            <div className="overview-widget-line">
              <NavigationLink href={link.href}>
                <Icon size={17} aria-hidden="true" />
                {link.title}
              </NavigationLink>
              {!loading && (
                <RowActions
                  label={title}
                  actions={[
                    ...(["count", "list", "bars"] as const)
                      .filter((mode) => mode !== display)
                      .map((mode) => ({
                        label: t(`widget.${mode}`),
                        onClick: () => patch({ display: mode }),
                      })),
                    {
                      label: t(wide ? "widget.narrow" : "widget.wide"),
                      onClick: () => patch({ wide: !wide }),
                    },
                    {
                      label: t("widget.up"),
                      disabled: index === 0,
                      onClick: () => save(moveWidget(widgets, id, -1)),
                    },
                    {
                      label: t("widget.down"),
                      disabled: index === widgets.length - 1,
                      onClick: () => save(moveWidget(widgets, id, 1)),
                    },
                    {
                      label: t("widget.remove"),
                      onClick: () => save(widgets.filter((w) => w.id !== id)),
                    },
                  ]}
                />
              )}
            </div>
            <h2>{title}</h2>
            {loading ? (
              <Skeleton variant="value" />
            ) : (
              <WidgetBody widget={widget} teacher={model.teacher} />
            )}
          </Panel>
        );
      })}
    </section>
  );
}

function WidgetBody({ widget, teacher }: { widget: Widget; teacher: boolean }) {
  const { t, i18n } = useTranslation("overview");
  const { day } = useSchoolDay();
  const [all, setAll] = useState(false);
  const user = useAuthUser();
  const session = useAuthStore((state) => state.sessionVersion);
  const person = personIdFor(user) ?? "";
  const { id, display } = widget;
  const days = widget.days ?? period(id) ?? 7;
  const moduleLink = useModuleLink();
  const assignment = useExtension("records.link.school_assignments");
  const grade = useExtension("records.link.student_grades");
  const form = useExtension("records.link.form_versions");
  const target = { assignments: assignment, grading: grade, forms: form } as Partial<
    Record<string, typeof grade>
  >;
  function item(row: Entry, summary = false) {
    const href = row.query ? moduleLink(sources[id], row.query) : target[sources[id]]?.(row.key);
    const entry =
      id === "absent" || id === "late"
        ? { ...row, title: t("widget.recorded", { date: row.title }) }
        : row;
    const content = (
      <Item
        unread={id === "unread" || id === "chats"}
        row={summary ? { ...entry, value: undefined } : entry}
      />
    );
    return href ? (
      <Link className="overview-widget-link" href={href}>
        {content}
      </Link>
    ) : (
      content
    );
  }

  const query = useQuery({
    queryKey: [
      sources[id],
      "overview",
      feedFor(id),
      days,
      session,
      user?.id,
      user?.active_role,
      person,
      teacher,
      day,
      i18n.language,
    ],
    queryFn: ({ signal }) => widgetData(id, day, person, teacher, signal, days),
    staleTime: 60000,
    retry: false,
    gcTime: 60000,
  });
  if (query.isPending) return <Skeleton variant="value" />;
  if (query.error) return <ErrorState error={query.error} onRetry={query.refetch} />;
  const rows = query.data.data[id] ?? [];
  const limit = widget.wide ? 6 : 3;
  const groups = display === "bars" ? buckets(rows) : [];
  const chart = groups.slice(0, 4);
  if (groups.length > 4)
    chart.push([t("widget.others"), groups.slice(4).reduce((sum, [, count]) => sum + count, 0)]);
  return (
    <>
      {query.data.partial && <small>{t("widget.partial")}</small>}
      {display === "count" ? (
        <div className="overview-widget-total">
          <strong>{rows.length}</strong>
          {rows[0] ? item(rows[0], true) : <small>{t("widget.empty")}</small>}
        </div>
      ) : !rows.length ? (
        <small>{t("widget.empty")}</small>
      ) : display === "list" ? (
        <>
          <ul className="ui-plain-list">
            {rows.slice(0, limit).map((row) => (
              <li key={row.key}>{item(row)}</li>
            ))}
          </ul>
          {rows.length > limit && (
            <NavigationButton size="inline" aria-haspopup="dialog" onClick={() => setAll(true)}>
              {t("widget.more", { count: rows.length - limit })}
            </NavigationButton>
          )}
          {all && (
            <Dialog
              open
              showCancel
              title={t(`widget.${id}`, { days })}
              onClose={() => setAll(false)}
            >
              {query.data.partial && <small>{t("widget.partial")}</small>}
              <ul className="ui-flat-list overview-widget-all">
                {rows.map((row) => (
                  <li key={row.key}>{item(row)}</li>
                ))}
              </ul>
            </Dialog>
          )}
        </>
      ) : (
        <ul className="ui-plain-list">
          {chart.map(([label, count]) => (
            <li key={label} className="overview-widget-bar">
              <div className="overview-widget-line">
                <span>{label}</span>
                <strong>
                  {count} / {rows.length}
                </strong>
              </div>
              <ProgressMeter label={label} value={count} max={rows.length} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Item({ row, unread }: { row: Entry; unread: boolean }) {
  const { t } = useTranslation("core");
  return (
    <div className="overview-widget-line">
      <div className="overview-widget-item">
        <strong>{row.title}</strong>
        {row.detail && <small>{row.detail}</small>}
      </div>
      {row.value != null &&
        (unread ? (
          <CountIndicator
            count={Number(row.value)}
            label={t("notifications.unreadCount", { count: Number(row.value) })}
          />
        ) : (
          <strong>{row.value}</strong>
        ))}
    </div>
  );
}
