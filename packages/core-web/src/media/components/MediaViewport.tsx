import type { ReactNode } from "react";

import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Minus, Plus } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { Tooltip } from "../../ui/overlays/Tooltip";
import { useMediaZoom } from "../hooks/useMediaZoom";

// pro vice souboru v prohlizeci, pro jedinou prilohu staci MediaViewport.
export function MediaPager({
  kind,
  current,
  count,
  select,
}: {
  kind: "file" | "page";
  current: number;
  count: number;
  select: (next: number) => void;
}) {
  const { t } = useTranslation();
  const label = t(kind === "file" ? "media.position" : "media.page", { current, count });
  const Back = kind === "file" ? ChevronLeft : ChevronUp;
  const Forward = kind === "file" ? ChevronRight : ChevronDown;
  const previous = t(kind === "file" ? "media.previous" : "media.previousPage");
  const next = t(kind === "file" ? "media.next" : "media.nextPage");
  return (
    <div className="ui-viewer-stepper">
      <NavigationButton
        aria-label={previous}
        title={previous}
        disabled={current <= 1}
        onClick={() => select(current - 1)}
      >
        <Back aria-hidden="true" />
      </NavigationButton>
      <Tooltip label={label}>
        <span aria-live="polite">
          <span className="sr-only">{label}</span>
          <span aria-hidden="true" className="ui-viewer-position">
            {label}
          </span>
          <span aria-hidden="true" className="ui-viewer-counter">
            {t("media.counter", { current, count })}
          </span>
        </span>
      </Tooltip>
      <NavigationButton
        aria-label={next}
        title={next}
        disabled={current >= count}
        onClick={() => select(current + 1)}
      >
        <Forward aria-hidden="true" />
      </NavigationButton>
    </div>
  );
}

// pro zobrazeni vybraneho media, prepinani souboru ponech MediaPager.
export function MediaViewport({
  ready,
  onZoomSettled,
  pages,
  children,
}: {
  ready: boolean;
  onZoomSettled?: (scale: number) => void;
  pages?: ReactNode;
  children: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const { stage, percent, maxPercent, change } = useMediaZoom(ready);
  const hint = useId();
  const formatter = useMemo(
    () => new Intl.NumberFormat(i18n.language, { style: "percent" }),
    [i18n.language],
  );
  const level = formatter.format(percent / 100);
  const [announcement, announce] = useState("");
  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => {
      announce(level);
      if (percent > 100) onZoomSettled?.(percent / 100);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [onZoomSettled, ready, percent, level]);
  return (
    <>
      <div ref={stage} data-viewer-space className="media-stage" data-ready={ready || undefined}>
        {children}
      </div>
      <div className="ui-viewer-controls">
        {pages}
        <div className="ui-viewer-stepper">
          <span className="sr-only" role="status">
            {ready && announcement}
          </span>
          <span className="sr-only" id={hint}>
            {t("media.zoomKeys")}
          </span>
          <NavigationButton
            title={t("media.zoomOut")}
            aria-label={t("media.zoomOut")}
            disabled={!ready || percent <= 100}
            onClick={() => change(-1)}
          >
            <Minus />
          </NavigationButton>
          <NavigationButton
            size="default"
            title={t("media.fit")}
            aria-label={t("copy.labelValue", { label: t("media.fit"), value: level })}
            aria-describedby={hint}
            aria-keyshortcuts="0"
            disabled={!ready}
            onClick={() => change(0)}
          >
            {level}
          </NavigationButton>
          <NavigationButton
            title={t("media.zoomIn")}
            aria-label={t("media.zoomIn")}
            disabled={!ready || percent >= maxPercent}
            onClick={() => change(1)}
          >
            <Plus />
          </NavigationButton>
        </div>
      </div>
    </>
  );
}
