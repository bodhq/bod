import { Accessibility, LayoutGrid, Palette, PanelLeft, RotateCcw, Type } from "lucide-react";
import { useTheme } from "next-themes";

import { AccentChoice } from "../../appearance/components/AccentChoice";
import { ThemeChoice } from "../../appearance/components/ThemeChoice";
import { appearanceDefaults, useAppearanceStore } from "../../appearance/preferences";
import { useQueryValue } from "../../hooks/useQueryValue";
import { useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { type Choice, ChoiceGroup } from "../../ui/forms/ChoiceGroup";
import { SwitchField } from "../../ui/forms/Switch";
import { Panel } from "../../ui/layout/Panel";
import { SearchableSettings, SettingRow } from "../../ui/layout/Settings";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";
import { accentOptions } from "../../ui/styles/accents";

export default function AppearanceView() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const state = useAppearanceStore();
  const confirm = useConfirm();
  const accents = accentOptions.map((value) => ({ value, label: t(`appearance.${value}`) }));
  const accentName = accents.find(({ value }) => value === state.accentColor)?.label;
  const customized =
    (theme ?? "system") !== "system" ||
    (Object.keys(appearanceDefaults) as (keyof typeof appearanceDefaults)[]).some(
      (key) => state[key] !== appearanceDefaults[key],
    );

  const [area, setArea] = useQueryValue("appearance", "style");
  const groups = [
    {
      value: "style",
      icon: <Palette aria-hidden="true" size={18} />,
      label: t("appearance.style"),
      rows: [
        {
          id: "theme",
          terms: [
            t("appearance.theme"),
            t("appearance.light"),
            t("appearance.dark"),
            t("appearance.system"),
          ],
          content: (
            <SettingRow title={t("appearance.theme")}>
              <ThemeChoice />
            </SettingRow>
          ),
        },
        {
          id: "accent",
          terms: [t("appearance.accent"), ...accents.map(({ label }) => label)],
          content: (
            <SettingRow title={t("appearance.accent")} description={accentName}>
              <AccentChoice value={state.accentColor} onChange={state.setAccentColor} />
            </SettingRow>
          ),
        },
        choice("corners", t("appearance.corners"), state.corners, state.setCorners, [
          { value: "subtle", label: t("appearance.subtle") },
          { value: "soft", label: t("appearance.roundedDefault") },
          { value: "round", label: t("appearance.round") },
        ]),
        choice(
          "cursor",
          t("appearance.cursor"),
          state.cursor,
          state.setCursor,
          [
            { value: "system", label: t("appearance.cursorSystem") },
            {
              value: "bod",
              label: t("appearance.cursorBrand"),
              icon: <span aria-hidden="true" className="ui-cursor-sample" />,
            },
          ],
          t("appearance.cursorHint"),
        ),
      ],
    },
    {
      value: "layout",
      icon: <LayoutGrid aria-hidden="true" size={18} />,
      label: t("appearance.layout"),
      rows: [
        choice("density", t("appearance.density"), state.density, state.setDensity, [
          { value: "compact", label: t("appearance.compact") },
          { value: "standard", label: t("appearance.standard") },
          { value: "relaxed", label: t("appearance.relaxed") },
        ]),
        choice("width", t("appearance.width"), state.contentWidth, state.setContentWidth, [
          { value: "wide", label: t("appearance.wide") },
          { value: "focused", label: t("appearance.focused") },
        ]),
        toggle(
          "rows",
          t("appearance.rows"),
          t("appearance.rowsDescription"),
          state.stripedRows,
          state.setStripedRows,
        ),
      ],
    },
    {
      value: "navigation",
      icon: <PanelLeft aria-hidden="true" size={18} />,
      label: t("appearance.navigation"),
      rows: [
        toggle(
          "sidebar",
          t("appearance.sidebar"),
          t("appearance.sidebarDescription"),
          state.sidebarCollapsed,
          state.setSidebarCollapsed,
        ),
        toggle(
          "tabs",
          t("appearance.tabs"),
          t("appearance.tabsDescription"),
          state.tabsIconsOnly,
          state.setTabsIconsOnly,
        ),
        choice(
          "overviewClock",
          t("appearance.overviewClock"),
          state.overviewClock,
          state.setOverviewClock,
          [
            { value: "digital", label: t("appearance.digital") },
            { value: "analog", label: t("appearance.analog") },
            { value: "hidden", label: t("appearance.hideClock") },
          ],
        ),
      ],
    },
    {
      value: "font",
      icon: <Type aria-hidden="true" size={18} />,
      label: t("appearance.font"),
      rows: [
        choice("textSize", t("appearance.textSize"), state.textSize, state.setTextSize, [
          { value: "sm", label: t("appearance.small") },
          { value: "md", label: t("appearance.default") },
          { value: "lg", label: t("appearance.large") },
        ]),
        choice("fontFamily", t("appearance.fontFamily"), state.fontFamily, state.setFontFamily, [
          { value: "brand", label: t("copy.brandFont") },
          { value: "system", label: t("appearance.systemFont") },
        ]),
      ],
    },
    {
      value: "accessibility",
      icon: <Accessibility aria-hidden="true" size={18} />,
      label: t("appearance.accessibility"),
      rows: [
        toggle(
          "contrast",
          t("appearance.contrast"),
          t("appearance.contrastDescription"),
          state.highContrast,
          state.setHighContrast,
        ),
        toggle(
          "reduceMotion",
          t("appearance.reduceMotion"),
          t("appearance.reduceMotionDescription"),
          state.reduceMotion,
          state.setReduceMotion,
        ),
      ],
    },
  ];
  return (
    <Panel stack>
      <SearchableSettings
        label={t("appearance.title")}
        searchLabel={t("appearance.search")}
        emptyLabel={t("appearance.noResults")}
        groups={groups}
        value={area}
        onChange={setArea}
        footer={
          <div className="page-actions">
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
          </div>
        }
      />
    </Panel>
  );
}

function choice(
  id: string,
  label: string,
  value: string,
  onChange: (value: string) => void,
  options: Choice<string>[],
  description?: string,
) {
  return {
    id,
    terms: [label, description ?? "", ...options.map((option) => option.label)],
    content: (
      <SettingRow title={label} description={description}>
        <ChoiceGroup label={label} value={value} onChange={onChange} options={options} />
      </SettingRow>
    ),
  };
}

function toggle(
  id: string,
  label: string,
  description: string,
  checked: boolean,
  onChange: (checked: boolean) => void,
) {
  return {
    id,
    terms: [label, description],
    content: (
      <SwitchField label={label} description={description} checked={checked} onChange={onChange} />
    ),
  };
}
