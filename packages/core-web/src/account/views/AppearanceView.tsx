import { Check, RotateCcw } from "lucide-react";
import { useTheme } from "next-themes";

import { accentOptions } from "../../appearance/accents";
import { ThemeChoice } from "../../appearance/components/ThemeChoice";
import { appearanceDefaults, useAppearanceStore } from "../../appearance/preferences";
import { useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";
import { SwitchField } from "../../ui/forms/Switch";
import { ContentColumns } from "../../ui/layout/ContentColumns";
import { Panel, PanelHeader } from "../../ui/layout/Panel";
import { SettingRow, SettingsList } from "../../ui/layout/Settings";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";

export default function AppearanceView() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const state = useAppearanceStore();
  const confirm = useConfirm();
  const accents = accentOptions.map((value) => ({
    value,
    label: t(`appearance.${value}`),
    content: (
      <span
        aria-hidden="true"
        className="ui-swatch"
        style={{ backgroundColor: `var(--swatch-${value})` }}
      >
        <Check size={16} strokeWidth={2.5} />
      </span>
    ),
  }));
  const customized =
    (theme ?? "system") !== "system" ||
    (Object.keys(appearanceDefaults) as (keyof typeof appearanceDefaults)[]).some(
      (key) => state[key] !== appearanceDefaults[key],
    );

  return (
    <>
      <Panel className="ui-stack">
        <PanelHeader
          title={t("appearance.title")}
          actions={
            <Button
              variant="secondary"
              size="sm"
              disabled={!customized}
              onClick={() =>
                confirm({
                  title: t("appearance.resetTitle"),
                  description: t("appearance.resetConfirm"),
                  confirmLabel: t("appearance.reset"),
                  tone: "warning",
                  onConfirm: () => {
                    state.reset();
                    setTheme("system");
                  },
                })
              }
            >
              <RotateCcw size={16} aria-hidden="true" />
              {t("appearance.reset")}
            </Button>
          }
        />
        <SettingsList>
          <SettingRow title={t("appearance.theme")}>
            <ThemeChoice />
          </SettingRow>
          <SettingRow title={t("appearance.corners")}>
            <ChoiceGroup
              label={t("appearance.corners")}
              value={state.corners}
              onChange={state.setCorners}
              options={[
                { value: "subtle", label: t("appearance.subtle") },
                { value: "soft", label: t("appearance.roundedDefault") },
                { value: "round", label: t("appearance.round") },
              ]}
            />
          </SettingRow>
          <SettingRow
            title={t("appearance.accent")}
            description={accents.find(({ value }) => value === state.accentColor)?.label}
          >
            <ChoiceGroup
              label={t("appearance.accent")}
              layout="swatches"
              value={state.accentColor}
              onChange={state.setAccentColor}
              options={accents}
            />
          </SettingRow>
        </SettingsList>
      </Panel>
      <ContentColumns layout="paired">
        <Panel className="ui-stack">
          <PanelHeader title={t("appearance.layout")} />
          <SettingsList>
            <SettingRow title={t("appearance.density")}>
              <ChoiceGroup
                label={t("appearance.density")}
                value={state.density}
                onChange={state.setDensity}
                options={[
                  { value: "compact", label: t("appearance.compact") },
                  { value: "standard", label: t("appearance.standard") },
                  { value: "relaxed", label: t("appearance.relaxed") },
                ]}
              />
            </SettingRow>
            <SettingRow title={t("appearance.width")}>
              <ChoiceGroup
                label={t("appearance.width")}
                value={state.contentWidth}
                onChange={state.setContentWidth}
                options={[
                  { value: "wide", label: t("appearance.wide") },
                  { value: "focused", label: t("appearance.focused") },
                ]}
              />
            </SettingRow>
            <SwitchField
              label={t("appearance.sidebar")}
              description={t("appearance.sidebarDescription")}
              checked={state.sidebarCollapsed}
              onChange={state.setSidebarCollapsed}
            />
            <SwitchField
              label={t("appearance.tabs")}
              description={t("appearance.tabsDescription")}
              checked={state.tabsIconsOnly}
              onChange={state.setTabsIconsOnly}
            />
            <SwitchField
              label={t("appearance.rows")}
              description={t("appearance.rowsDescription")}
              checked={state.stripedRows}
              onChange={state.setStripedRows}
            />
          </SettingsList>
        </Panel>
        <div className="ui-stack">
          <Panel className="ui-stack">
            <PanelHeader title={t("appearance.font")} />
            <SettingsList>
              <SettingRow title={t("appearance.textSize")}>
                <ChoiceGroup
                  label={t("appearance.textSize")}
                  value={state.textSize}
                  onChange={state.setTextSize}
                  options={[
                    { value: "sm", label: t("appearance.small") },
                    { value: "md", label: t("appearance.default") },
                    { value: "lg", label: t("appearance.large") },
                  ]}
                />
              </SettingRow>
              <SettingRow title={t("appearance.fontFamily")}>
                <ChoiceGroup
                  label={t("appearance.fontFamily")}
                  value={state.fontFamily}
                  onChange={state.setFontFamily}
                  options={[
                    { value: "brand", label: t("copy.brandFont") },
                    { value: "system", label: t("appearance.systemFont") },
                  ]}
                />
              </SettingRow>
            </SettingsList>
          </Panel>
          <Panel className="ui-stack">
            <PanelHeader title={t("appearance.accessibility")} />
            <SettingsList>
              <SwitchField
                label={t("appearance.reduceMotion")}
                description={t("appearance.reduceMotionDescription")}
                checked={state.reduceMotion}
                onChange={state.setReduceMotion}
              />
              <SwitchField
                label={t("appearance.contrast")}
                description={t("appearance.contrastDescription")}
                checked={state.highContrast}
                onChange={state.setHighContrast}
              />
            </SettingsList>
          </Panel>
        </div>
      </ContentColumns>
    </>
  );
}
