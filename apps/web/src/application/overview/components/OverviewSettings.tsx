import type { OverviewModel } from "../hooks/useOverview";

import {
  Button,
  ChoiceGroup,
  Panel,
  PanelHeader,
  SettingRow,
  SettingsBrowser,
  SettingsList,
  SwitchField,
  useConfirm,
  useOverviewClockMode,
  useSetOverviewClockMode,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

// nastaveni se projevi ihned, hodiny sdileji volbu s nastavenim vzhledu uctu.
export function OverviewSettings({
  model,
  onClose,
}: {
  model: OverviewModel;
  onClose: () => void;
}) {
  const { t } = useTranslation("overview");
  const { t: core } = useTranslation();
  const confirm = useConfirm();
  const clock = useOverviewClockMode();
  const setClock = useSetOverviewClockMode();
  const { preferences, links, available } = model;
  const { values, update, toggle } = preferences;
  const [section, setSection] = useState("layout");
  const options: { value: string; label: string }[] = [
    { value: "layout", label: t("settings.layout") },
  ];
  if (available.length) options.push({ value: "content", label: t("settings.content") });
  if (links.length) options.push({ value: "pins", label: t("settings.pins") });
  const current = options.some((item) => item.value === section) ? section : "layout";
  return (
    <Panel className="ui-stack">
      <PanelHeader title={t("settings.heading")} description={t("settings.hint")} />
      <SettingsBrowser
        label={t("settings.heading")}
        options={options.map((item) =>
          item.value === "pins" ? { ...item, description: t("settings.pinHint") } : item,
        )}
        value={current}
        onChange={setSection}
      >
        <SettingsList>
          {current === "layout" && (
            <>
              <SettingRow title={core("appearance.overviewClock")}>
                <ChoiceGroup
                  label={core("appearance.overviewClock")}
                  value={clock}
                  onChange={setClock}
                  options={[
                    { value: "analog", label: core("appearance.analog") },
                    { value: "digital", label: core("appearance.digital") },
                    { value: "hidden", label: core("appearance.hideClock") },
                  ]}
                />
              </SettingRow>
              <SwitchField
                label={t("settings.compact")}
                checked={values.compact}
                onChange={(compact) => update({ compact })}
              />
              <SwitchField
                label={t("settings.glass")}
                checked={values.glass}
                onChange={(glass) => update({ glass })}
              />
              {model.split && (
                <>
                  <SettingRow title={t("settings.arrangement")}>
                    <ChoiceGroup
                      label={t("settings.arrangement")}
                      value={values.layout}
                      onChange={(layout: typeof values.layout) => update({ layout })}
                      options={[
                        { value: "columns", label: t("settings.columns") },
                        { value: "stack", label: t("settings.stack") },
                      ]}
                    />
                  </SettingRow>
                  <SwitchField
                    label={t("settings.first")}
                    checked={values.sideFirst}
                    onChange={(sideFirst) => update({ sideFirst })}
                  />
                </>
              )}
            </>
          )}
          {current === "content" &&
            available.map(({ id, label }) => (
              <SwitchField
                key={id}
                label={label}
                checked={!values.hidden.includes(id)}
                onChange={(checked) => toggle("hidden", id, !checked)}
              />
            ))}
          {current === "pins" &&
            links.map(({ id, title }) => (
              <SwitchField
                key={id}
                label={title}
                checked={values.pins.includes(id)}
                onChange={(checked) => toggle("pins", id, checked)}
              />
            ))}
        </SettingsList>
      </SettingsBrowser>
      {preferences.failed && <p role="alert">{t("settings.failed")}</p>}
      <div className="page-actions">
        <Button
          variant="secondary"
          disabled={!preferences.customized}
          onClick={() =>
            confirm({
              title: t("settings.resetTitle"),
              description: t("settings.resetHint"),
              tone: "warning",
              confirmLabel: t("settings.reset"),
              onConfirm: preferences.reset,
            })
          }
        >
          {t("settings.reset")}
        </Button>
        <Button onClick={onClose}>{t("settings.done")}</Button>
      </div>
    </Panel>
  );
}
