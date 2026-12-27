import { Logo, NavigationButton, PanelHeader, PanelToolbar, useTranslation } from "@bod/core";
import { Moon, Sun } from "lucide-react";

export function GalleryMasthead({ dark, onToggle }: { dark: boolean; onToggle: () => void }) {
  const { t } = useTranslation("gallery");
  const Icon = dark ? Sun : Moon;
  const themeLabel = t(dark ? "lightMode" : "darkMode");
  return (
    <header className="gallery-masthead">
      <div className="ui-glass-art gallery-glass" aria-hidden="true" />
      <div className="gallery-identity">
        <PanelToolbar>
          <Logo className="gallery-logo" />
          <span className="gallery-wordmark">{t("system")}</span>
        </PanelToolbar>
        <NavigationButton aria-label={themeLabel} title={themeLabel} onClick={onToggle}>
          <Icon size={18} aria-hidden="true" />
        </NavigationButton>
      </div>
      <div className="gallery-cover">
        <div className="gallery-copy">
          <PanelHeader
            level="h1"
            variant="intro"
            title={t("galleryTitle")}
            description={t("intro")}
          />
        </div>
      </div>
    </header>
  );
}
