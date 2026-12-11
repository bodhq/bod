import { RotateCcw } from "lucide-react";
import { useTheme } from "next-themes";
import { useId } from "react";

import { accentOptions } from "../../appearance/accents";
import { useAppearanceStore } from "../../appearance/preferences";
import { ThemeChoice } from "../../appearance/ThemeChoice";
import { useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";
import { SwitchField } from "../../ui/forms/Switch";
import { Section } from "../../ui/layout/Page";
import "../account.css";
import { AccountPage } from "../layout/AccountPage";

export default function AppearanceView() {
  const { t } = useTranslation();
  const { setTheme } = useTheme();
  const state = useAppearanceStore();
  const id = useId();
  return (
    <AccountPage title={t("appearance.title")}>
      <section className="account-settings">
        <Section
          title={t("appearance.theme")}
          description={t("appearance.themeDescription")}
          actions={
            <Button
              variant="secondary"
              tone="warning"
              onClick={() => {
                state.reset();
                setTheme("system");
              }}
            >
              <RotateCcw size={15} aria-hidden="true" />
              {t("appearance.reset")}
            </Button>
          }
        >
          <ThemeChoice />
        </Section>
        <Section title={t("appearance.accent")} description={t("appearance.accentDescription")}>
          <ChoiceGroup
            label={t("appearance.accent")}
            layout="grid"
            value={state.accentColor}
            onChange={state.setAccentColor}
            options={accentOptions.map((value) => ({
              value,
              label: t(`appearance.${value}`),
              icon: (
                <span
                  aria-hidden="true"
                  className="accent-swatch"
                  style={{ backgroundColor: `var(--swatch-${value})` }}
                />
              ),
            }))}
          />
        </Section>
        <Section title={t("appearance.layout")} description={t("appearance.layoutDescription")}>
          <div className="preference-groups">
            <div className="preference-field">
              <p>{t("appearance.density")}</p>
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
            </div>
            <div className="preference-field">
              <p>{t("appearance.width")}</p>
              <ChoiceGroup
                label={t("appearance.width")}
                value={state.contentWidth}
                onChange={state.setContentWidth}
                options={[
                  { value: "wide", label: t("appearance.wide") },
                  { value: "focused", label: t("appearance.focused") },
                ]}
              />
            </div>
          </div>
          <SwitchField
            id={`${id}-sidebar`}
            label={t("appearance.sidebar")}
            description={t("appearance.sidebarDescription")}
            checked={state.sidebarCollapsed}
            onChange={state.setSidebarCollapsed}
          />
          <SwitchField
            id={`${id}-tabs`}
            label={t("appearance.tabs")}
            description={t("appearance.tabsDescription")}
            checked={state.tabsIconsOnly}
            onChange={state.setTabsIconsOnly}
          />
          <SwitchField
            id={`${id}-rows`}
            label={t("appearance.rows")}
            description={t("appearance.rowsDescription")}
            checked={state.stripedRows}
            onChange={state.setStripedRows}
          />
        </Section>
        <Section title={t("appearance.font")} description={t("appearance.fontDescription")}>
          <div className="preference-groups">
            <div className="preference-field">
              <p>{t("appearance.textSize")}</p>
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
            </div>
            <div className="preference-field">
              <p>{t("appearance.fontFamily")}</p>
              <ChoiceGroup
                label={t("appearance.fontFamily")}
                value={state.fontFamily}
                onChange={state.setFontFamily}
                options={[
                  { value: "brand", label: t("copy.brandFont") },
                  { value: "system", label: t("appearance.systemFont") },
                ]}
              />
            </div>
          </div>
        </Section>
        <Section title={t("appearance.shape")} description={t("appearance.shapeDescription")}>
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
        </Section>
        <Section
          title={t("appearance.accessibility")}
          description={t("appearance.accessibilityDescription")}
        >
          <SwitchField
            id={`${id}-motion`}
            label={t("appearance.reduceMotion")}
            description={t("appearance.reduceMotionDescription")}
            checked={state.reduceMotion}
            onChange={state.setReduceMotion}
          />
          <SwitchField
            id={`${id}-contrast`}
            label={t("appearance.contrast")}
            description={t("appearance.contrastDescription")}
            checked={state.highContrast}
            onChange={state.setHighContrast}
          />
        </Section>
      </section>
    </AccountPage>
  );
}
