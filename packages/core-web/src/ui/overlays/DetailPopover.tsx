import type { ComponentProps, ReactNode } from "react";

import { X } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { NavigationButton } from "../navigation/NavigationButton";
import { Popover } from "./Popover";

// pro cteni zaznamu vedle jeho zdroje, formular patri do dialogu.
export function DetailPopover({
  title,
  trigger,
  children,
}: {
  title: string;
  trigger: ComponentProps<typeof Popover>["trigger"];
  children: ReactNode;
}) {
  return (
    <Popover contextual lazy label={title} size="detail" trigger={trigger}>
      {(close) => (
        <>
          <DetailBar title={title} close={close} />
          <div className="ui-detail-body">{children}</div>
        </>
      )}
    </Popover>
  );
}

// Při zalomení nadpisu musí pod lištou zůstat prostor pro práci s detailem.
function observeDetailBar(bar: HTMLElement | null) {
  const panel = bar?.closest<HTMLElement>(".ui-popover");
  if (!bar || !panel) return;
  const measure = () => {
    const height = bar.offsetHeight;
    panel.style.setProperty("--detail-bar-height", `${height}px`);
    panel.toggleAttribute("data-scroll-all", height * 2 > panel.clientHeight);
  };
  // Přepnutí sticky lišty mění výšku sledovaného obsahu. Zápis oddělíme
  // od doručení rozměrů a spojíme změny panelu i lišty v jednom snímku.
  let frame = 0;
  const observer = new ResizeObserver(() => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      measure();
    });
  });
  observer.observe(bar, { box: "border-box" });
  observer.observe(panel);
  measure();
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    panel.style.removeProperty("--detail-bar-height");
    panel.removeAttribute("data-scroll-all");
  };
}

// spolecne zahlavi nahledu a rychlych nabidek, zavreni zustava posledni akci
export function DetailBar({
  title,
  close,
  children,
}: {
  title: ReactNode;
  close: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <header ref={observeDetailBar} className="ui-detail-bar">
      <h3>{title}</h3>
      {children}
      <NavigationButton aria-label={t("common.close")} onClick={close}>
        <X aria-hidden="true" size={18} />
      </NavigationButton>
    </header>
  );
}
