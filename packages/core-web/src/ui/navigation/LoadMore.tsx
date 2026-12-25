import { type RefObject, useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";

import { useTranslation } from "../../i18n/runtime";
import { firstControl } from "../overlays/focus";
import { NavigationButton } from "./NavigationButton";

export interface LoadMoreProps {
  hasMore: boolean;
  onLoad: () => void;
  loaded: number;
  pending?: boolean;
  failed?: boolean;
  changed?: boolean;
  label?: string;
  listRef?: RefObject<HTMLElement | null>;
}

function scrollParent(element: HTMLElement) {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (
      /(auto|scroll)/.test(getComputedStyle(parent).overflowY) &&
      parent.scrollHeight > parent.clientHeight
    )
      return parent;
  }
  return null;
}

// pro dalsi davku ze serveru ve stejnem seznamu, pro mistni data pouzij MoreRows.
export function LoadMore({
  hasMore,
  loaded,
  pending,
  failed,
  changed,
  onLoad,
  label,
  listRef,
}: LoadMoreProps) {
  const { t } = useTranslation();
  const marker = useRef<HTMLDivElement>(null);
  const manual = useRef<{ button: HTMLButtonElement; last: Element; loaded: number } | null>(null);
  useLayoutEffect(() => {
    if (pending || !manual.current) return;
    const request = manual.current;
    manual.current = null;
    if (failed || loaded <= request.loaded || request.last.parentElement !== listRef?.current)
      return;
    const { button, last } = request;
    if (
      document.activeElement !== button &&
      (button.isConnected || document.activeElement !== document.body)
    )
      return;
    const row = last.nextElementSibling;
    if (!(row instanceof HTMLElement)) return;
    const control = firstControl(row);
    if (!control && !row.hasAttribute("tabindex")) row.tabIndex = -1;
    (control ?? row).focus({ preventScroll: true });
    row.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [failed, listRef, loaded, pending]);
  const automatic = hasMore && !pending && !failed && !changed;
  const action = t(changed ? "pagination.refresh" : failed ? "common.retry" : "pagination.more");
  const load = useEffectEvent((progress: number) => {
    if (automatic && progress === loaded) onLoad();
  });
  useEffect(() => {
    const element = marker.current;
    if (!automatic || !element || typeof IntersectionObserver === "undefined") return;
    let active = true;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!active || !entry?.isIntersecting) return;
        observer.disconnect();
        load(loaded);
      },
      { root: scrollParent(element), rootMargin: "0px 0px 320px" },
    );
    observer.observe(element);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [automatic, loaded]);
  if (!hasMore) return null;
  return (
    <div ref={marker} className="ui-load-more">
      <span role="status">
        {pending
          ? t("common.loading")
          : changed
            ? t("pagination.changed")
            : failed
              ? t("pagination.failed")
              : null}
      </span>
      <NavigationButton
        size="default"
        aria-disabled={!!pending}
        aria-label={label ? t("copy.labelValue", { label, value: action }) : undefined}
        onClick={(event) => {
          if (pending) return;
          const last = listRef?.current?.lastElementChild;
          if (last && !changed && event.detail === 0) {
            manual.current = { button: event.currentTarget, last, loaded };
          }
          onLoad();
        }}
      >
        {action}
      </NavigationButton>
    </div>
  );
}

// pro odkryti dalsich mistnich radku, pro dotaz na server pouzij LoadMore.
export function MoreRows({
  offset,
  total,
  pageSize,
  onChange,
  label,
  listRef,
}: {
  offset: number;
  total: number;
  pageSize: number;
  onChange: (offset: number) => void;
  label?: string;
  listRef?: LoadMoreProps["listRef"];
}) {
  const end = offset + pageSize;
  return (
    <LoadMore
      listRef={listRef}
      loaded={end}
      hasMore={end < total}
      onLoad={() => onChange(end)}
      label={label}
    />
  );
}
