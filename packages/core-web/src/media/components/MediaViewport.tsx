import type { ReactNode } from "react";

import { ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { useMediaZoom } from "../hooks/useMediaZoom";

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
  return (
    <div className="media-pager">
      <NavigationButton
        aria-label={t(kind === "file" ? "media.previous" : "media.previousPage")}
        disabled={current <= 1}
        onClick={() => select(current - 1)}
      >
        <ChevronLeft />
      </NavigationButton>
      <span aria-live="polite" title={label}>
        <span className="media-position">{label}</span>
        <span aria-hidden="true" className="media-short-position">
          {t("media.counter", { current, count })}
        </span>
      </span>
      <NavigationButton
        aria-label={t(kind === "file" ? "media.next" : "media.nextPage")}
        disabled={current >= count}
        onClick={() => select(current + 1)}
      >
        <ChevronRight />
      </NavigationButton>
    </div>
  );
}

export function MediaViewport({
  ready,
  onZoomSettled,
  tools,
  children,
}: {
  ready: boolean;
  onZoomSettled?: (scale: number) => void;
  tools?: ReactNode;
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
      <div ref={stage} className="media-stage" data-ready={ready || undefined}>
        {children}
      </div>
      <div className="media-tools">
        {tools}
        <div className="media-zoom">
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
