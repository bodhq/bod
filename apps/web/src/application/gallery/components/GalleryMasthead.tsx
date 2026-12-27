import { Logo, NavigationButton, PanelHeader, PanelToolbar, useTranslation } from "@bod/core";
import { Moon, Sun } from "lucide-react";

import { AccentSculpture } from "./AccentSculpture";

export function GalleryMasthead({ dark, onToggle }: { dark: boolean; onToggle: () => void }) {
  const { t } = useTranslation("gallery");
  const Icon = dark ? Sun : Moon;
  return (
    <header className="gallery-masthead">
      <div className="gallery-identity">
        <PanelToolbar>
          <Logo className="gallery-logo" />
          <span className="gallery-wordmark">{t("system")}</span>
        </PanelToolbar>
        <NavigationButton size="default" onClick={onToggle}>
          <Icon size={18} aria-hidden="true" />
          {t(dark ? "lightMode" : "darkMode")}
        </NavigationButton>
      </div>
      <div className="gallery-cover">
        <AccentSculpture />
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
