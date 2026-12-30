import type { OverviewModel } from "../hooks/useOverview";

import {
  Button,
  ChoiceGroup,
  NavigationButton,
  Select,
  SettingRow,
  SwitchField,
  useTranslation,
} from "@bod/core";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";

import { type Display, moveWidget, period, sources, type Widget } from "./catalog";

export function WidgetSettings({ model }: { model: OverviewModel }) {
  const { t } = useTranslation("overview");
  const { catalog, widgets, preferences } = model;
  const save = (widgets: Widget[]) => preferences.update({ widgets });
  const remaining = catalog.filter((id) => !widgets.some((w) => w.id === id));
  return (
    <>
      {remaining.length > 0 && (
        <Select
          label={t("widget.add")}
          value=""
          searchable
          onValueChange={(value) => {
            const id = remaining.find((key) => key === value);
            if (id) save([...widgets, { id, display: "list", wide: false }]);
          }}
        >
          <option value="">{t("widget.choose")}</option>
          {remaining.map((id) => (
            <option key={id} value={id}>
              {[
                model.links.find((item) => item.id === sources[id])?.title,
                t(`widget.${id}`, { days: period(id) ?? 7 }),
              ].join(" · ")}
            </option>
          ))}
        </Select>
      )}
      {widgets.map(({ id, wide, display, days }, index) => {
        const patch = (change: Partial<Widget>) =>
          save(widgets.map((item) => (item.id === id ? { ...item, ...change } : item)));
        const title = t(`widget.${id}`, { days: days ?? period(id) ?? 7 });
        return (
          <SettingRow
            key={id}
            title={title}
            description={model.links.find((link) => link.id === sources[id])?.title}
          >
            <div className="overview-widget-editor">
              <ChoiceGroup<Display>
                label={[t("widget.format"), title].join(" · ")}
                value={display}
                onChange={(display) => patch({ display })}
                options={(["count", "list", "bars"] as const).map((value) => ({
                  value,
                  label: t(`widget.${value}`),
                }))}
              />
              {period(id) && (
                <ChoiceGroup
                  label={[t("widget.period"), title].join(" · ")}
                  value={String(days ?? period(id))}
                  options={([7, 14, 30] as const).map((days) => ({
                    value: String(days),
                    label: t("widget.days", { days }),
                  }))}
                  onChange={(value) =>
                    patch({ days: value === "30" ? 30 : value === "14" ? 14 : 7 })
                  }
                />
              )}
              <div className="page-actions">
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
                    onClick={() => save(moveWidget(widgets, id, -1))}
                  >
                    <ArrowUp aria-hidden="true" />
                  </NavigationButton>
                  <NavigationButton
                    title={t("widget.down")}
                    aria-label={[t("widget.down"), title].join(" · ")}
                    disabled={index === widgets.length - 1}
                    onClick={() => save(moveWidget(widgets, id, 1))}
                  >
                    <ArrowDown aria-hidden="true" />
                  </NavigationButton>
                  <NavigationButton
                    title={t("widget.remove")}
                    aria-label={[t("widget.remove"), title].join(" · ")}
                    onClick={() => save(widgets.filter((item) => item.id !== id))}
                  >
                    <Trash2 aria-hidden="true" />
                  </NavigationButton>
                </div>
              </div>
            </div>
          </SettingRow>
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
