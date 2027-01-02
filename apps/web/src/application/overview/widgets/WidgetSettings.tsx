import type { OverviewModel } from "../hooks/useOverview";

import {
  Button,
  ChoiceGroup,
  DisclosureSummary,
  NavigationButton,
  Select,
  SwitchField,
  useTranslation,
} from "@bod/core";
import {
  ArrowDown,
  ArrowUp,
  ChartBar,
  ChartBarStacked,
  ChartPie,
  Hash,
  List,
  Trash2,
} from "lucide-react";
import { useLayoutEffect, useRef } from "react";

import {
  type Display,
  displays,
  type Metric,
  moveWidget,
  period,
  periods,
  sources,
  type Widget,
  widgetTitleKey,
  widgetTitleValues,
} from "./catalog";

const formats = {
  count: Hash,
  list: List,
  bars: ChartBar,
  ring: ChartPie,
  stacked: ChartBarStacked,
};

export function WidgetSettings({ model }: { model: OverviewModel }) {
  const { t } = useTranslation("overview");
  const { catalog, widgets, preferences } = model;
  const save = (widgets: Widget[]) => preferences.update({ widgets });
  const picker = useRef<HTMLButtonElement>(null);
  const rows = useRef(new Map<Metric, HTMLDetailsElement>());
  const pending = useRef<{ id?: Metric; expand: boolean } | null>(null);
  function arrange(next: Widget[], id?: Metric, expand = false) {
    pending.current = { id, expand };
    save(next);
  }
  useLayoutEffect(() => {
    const target = pending.current;
    if (!target) return;
    pending.current = null;
    const row = target.id && rows.current.get(target.id);
    if (row && target.expand) row.open = true;
    const control = row?.querySelector("summary") ?? picker.current;
    control?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
    control?.scrollIntoView({ block: "nearest" });
  });
  const remaining = catalog.filter((id) => !widgets.some((w) => w.id === id));
  return (
    <>
      {remaining.length > 0 && (
        <Select
          ref={picker}
          label={t("widget.add")}
          value=""
          searchable
          onValueChange={(value) => {
            const id = remaining.find((key) => key === value);
            if (id) arrange([...widgets, { id, display: "list", wide: false }], id, true);
          }}
        >
          <option value="">{t("widget.choose")}</option>
          {remaining.map((id) => (
            <option key={id} value={id}>
              {[
                model.links.find((item) => item.id === sources[id])?.title,
                t(widgetTitleKey(id, model.parent), widgetTitleValues(id)),
              ].join(" · ")}
            </option>
          ))}
        </Select>
      )}
      {widgets.map(({ id, wide, display, days }, index) => {
        const patch = (change: Partial<Widget>) =>
          save(widgets.map((item) => (item.id === id ? { ...item, ...change } : item)));
        const title = t(widgetTitleKey(id, model.parent), widgetTitleValues(id, days));
        return (
          <details
            key={id}
            ref={(node) => {
              if (node) rows.current.set(id, node);
              else rows.current.delete(id);
            }}
            className="overview-widget-settings"
          >
            <DisclosureSummary>
              <span className="overview-widget-item">
                <strong>{title}</strong>
                <small>
                  {[
                    model.links.find((link) => link.id === sources[id])?.title,
                    t(`widget.${display}`),
                    wide && t("widget.wide"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
            </DisclosureSummary>
            <div className="overview-widget-editor">
              <ChoiceGroup<Display>
                showLabel
                layout="icons"
                label={t("widget.format")}
                optionContext={title}
                value={display}
                onChange={(display) => patch({ display })}
                options={displays.map((value) => {
                  const Icon = formats[value];
                  return {
                    value,
                    label: t(`widget.${value}`),
                    content: <Icon aria-hidden="true" size={18} />,
                  };
                })}
              />
              {period(id) && (
                <ChoiceGroup
                  showLabel
                  layout="icons"
                  label={t("widget.period")}
                  optionContext={title}
                  value={String(days ?? period(id))}
                  options={periods.map((days) => ({
                    value: String(days),
                    label: t("widget.days", { days }),
                    content: String(days),
                  }))}
                  onChange={(value) =>
                    patch({ days: periods.find((days) => String(days) === value) })
                  }
                />
              )}
              <div className="overview-widget-controls">
                <SwitchField
                  label={t("widget.wide")}
                  checked={wide}
                  onChange={(wide) => patch({ wide })}
                />
                <div className="overview-widget-tools">
                  <NavigationButton
                    title={t("widget.up")}
                    aria-label={[t("widget.up"), title].join(" · ")}
                    disabled={!index}
                    onClick={() => arrange(moveWidget(widgets, id, -1), id)}
                  >
                    <ArrowUp aria-hidden="true" />
                  </NavigationButton>
                  <NavigationButton
                    title={t("widget.down")}
                    aria-label={[t("widget.down"), title].join(" · ")}
                    disabled={index === widgets.length - 1}
                    onClick={() => arrange(moveWidget(widgets, id, 1), id)}
                  >
                    <ArrowDown aria-hidden="true" />
                  </NavigationButton>
                  <NavigationButton
                    title={t("widget.remove")}
                    aria-label={[t("widget.remove"), title].join(" · ")}
                    onClick={() =>
                      arrange(
                        widgets.filter((item) => item.id !== id),
                        widgets[index + 1]?.id ?? widgets[index - 1]?.id,
                      )
                    }
                  >
                    <Trash2 aria-hidden="true" />
                  </NavigationButton>
                </div>
              </div>
            </div>
          </details>
        );
      })}
      <SwitchField
        label={t("widget.after")}
        checked={preferences.values.widgetsLast}
        onChange={(widgetsLast) => preferences.update({ widgetsLast })}
      />
      <Button
        variant="secondary"
        disabled={preferences.values.widgets === null && !preferences.values.widgetsLast}
        onClick={() => preferences.update({ widgets: null, widgetsLast: false })}
      >
        {t("widget.defaults")}
      </Button>
    </>
  );
}
