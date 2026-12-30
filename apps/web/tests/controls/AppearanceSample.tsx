import { Logo, NavigationButton, PanelHeader, PanelToolbar, useTranslation } from "@bod/core";
import { Moon, Sun } from "lucide-react";

export function AppearanceSample({ dark, onToggle }: { dark: boolean; onToggle: () => void }) {
  const { t } = useTranslation("specimen");
  const Icon = dark ? Sun : Moon;
  const themeLabel = t(dark ? "lightMode" : "darkMode");
  return (
    <header className="specimen-masthead">
      <div className="ui-glass-art specimen-glass" aria-hidden="true" />
      <div className="specimen-identity">
        <PanelToolbar>
          <Logo className="specimen-logo" />
          <span className="specimen-wordmark">{t("system")}</span>
        </PanelToolbar>
        <NavigationButton aria-label={themeLabel} title={themeLabel} onClick={onToggle}>
          <Icon size={18} aria-hidden="true" />
        </NavigationButton>
      </div>
      <div className="specimen-cover">
        <div className="specimen-copy">
          <PanelHeader
            level="h1"
            variant="intro"
            title={t("sampleTitle")}
            description={t("intro")}
          />
        </div>
      </div>
    </header>
  );
}
