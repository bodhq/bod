import { RotateCcw } from "lucide-react";
import { useTheme } from "next-themes";
import { useId } from "react";

import { accentOptions } from "../../appearance/accents";
import { ThemeChoice } from "../../appearance/components/ThemeChoice";
import { appearanceDefaults, useAppearanceStore } from "../../appearance/preferences";
import { useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";
import { SwitchField } from "../../ui/forms/Switch";
import { ContentColumns } from "../../ui/layout/ContentColumns";
import { Panel, PanelHeader } from "../../ui/layout/Panel";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";
import "../account.css";
import { AccountPage } from "../layout/AccountPage";

export default function AppearanceView() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const state = useAppearanceStore();
  const confirm = useConfirm();
  const customized =
    (theme ?? "system") !== "system" ||
    (Object.keys(appearanceDefaults) as (keyof typeof appearanceDefaults)[]).some(
      (key) => state[key] !== appearanceDefaults[key],
    );
  const id = useId();
  return (
    <AccountPage title={t("appearance.title")}>
      <section className="account-settings">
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
          <div className="preference-groups">
            <div className="preference-field">
              <p>{t("appearance.theme")}</p>
              <ThemeChoice />
            </div>
            <div className="preference-field">
              <p>{t("appearance.corners")}</p>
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
            </div>
          </div>
          <div className="preference-field">
            <p>{t("appearance.accent")}</p>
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
          </div>
        </Panel>
        <ContentColumns layout="paired">
          <Panel className="ui-stack">
            <PanelHeader title={t("appearance.layout")} />
            <div className="ui-stack">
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

            <ul className="ui-setting-list">
              <li>
                <SwitchField
                  id={`${id}-sidebar`}
                  label={t("appearance.sidebar")}
                  description={t("appearance.sidebarDescription")}
                  checked={state.sidebarCollapsed}
                  onChange={state.setSidebarCollapsed}
                />
              </li>
              <li>
                <SwitchField
                  id={`${id}-tabs`}
                  label={t("appearance.tabs")}
                  description={t("appearance.tabsDescription")}
                  checked={state.tabsIconsOnly}
                  onChange={state.setTabsIconsOnly}
                />
              </li>
              <li>
                <SwitchField
                  id={`${id}-rows`}
                  label={t("appearance.rows")}
                  description={t("appearance.rowsDescription")}
                  checked={state.stripedRows}
                  onChange={state.setStripedRows}
                />
              </li>
            </ul>
          </Panel>
          <div className="ui-stack">
            <Panel className="ui-stack">
              <PanelHeader title={t("appearance.font")} />
              <div className="ui-stack">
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
            </Panel>
            <Panel className="ui-stack gap-2">
              <PanelHeader title={t("appearance.accessibility")} />
              <ul className="ui-setting-list">
                <li>
                  <SwitchField
                    id={`${id}-motion`}
                    label={t("appearance.reduceMotion")}
                    description={t("appearance.reduceMotionDescription")}
                    checked={state.reduceMotion}
                    onChange={state.setReduceMotion}
                  />
                </li>
                <li>
                  <SwitchField
                    id={`${id}-contrast`}
                    label={t("appearance.contrast")}
                    description={t("appearance.contrastDescription")}
                    checked={state.highContrast}
                    onChange={state.setHighContrast}
                  />
                </li>
              </ul>
            </Panel>
          </div>
        </ContentColumns>
      </section>
    </AccountPage>
  );
}
