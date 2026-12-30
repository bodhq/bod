import type { ReactNode } from "react";

import { createContext, useCallback, useContext, useRef } from "react";
import { createPortal } from "react-dom";

import { Popover } from "../overlays/Popover";
import { NavigationButton } from "./NavigationButton";

// do titulku telefonu patri pouze jedina navigace agendy, nikoli filtry uvnitr stranky.
export const MobileNavigationTarget = createContext<HTMLElement | null>(null);
export const SingleModuleNavigation = createContext(false);
export const NavigationIconsOnly = createContext(false);

// pro navigaci reagujici na dostupnou sirku, pri skryti textu zachovej pristupne nazvy.
export function ResponsiveNavigation({
  children,
  label,
  current,
  mobileTitle,
  count,
}: {
  children: (close?: () => void) => ReactNode;
  label?: string;
  current?: string;
  mobileTitle?: string;
  count: number;
}) {
  const target = useContext(MobileNavigationTarget);
  const single = useContext(SingleModuleNavigation);
  const mobile = single && current ? target : null;
  const title = current || label;
  const inline = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const focusVisibleNavigation = useCallback(() => {
    const active = inline.current?.querySelector<HTMLElement>(
      'a[aria-current="page"], button[aria-pressed="true"]',
    );
    const next = active?.getClientRects().length ? active : trigger.current;
    if (next?.getClientRects().length) next.focus({ preventScroll: true });
  }, []);
  // pri zmene sirky zanikne portal nebo se misto spoustece objevi radek odkazu
  const observeMenu = useCallback(
    (menu: HTMLDivElement | null) => {
      if (!menu) return;
      return () => {
        const button = trigger.current;
        if (!menu.contains(document.activeElement) && document.activeElement !== document.body)
          return;
        queueMicrotask(() => {
          if (document.activeElement !== document.body || button?.getClientRects().length) return;
          focusVisibleNavigation();
        });
      };
    },
    [focusVisibleNavigation],
  );
  const menu = title && (
    <Popover
      lazy
      triggerRef={trigger}
      label={label || title}
      className="responsive-navigation-popup"
      trigger={(props) => (
        <NavigationButton
          {...props}
          className="responsive-navigation-toggle"
          size="default"
          menuChevron
          disclosure
        >
          {label && current && label !== current && <span className="sr-only">{label} </span>}
          <span className="nav-label">{mobile && mobileTitle ? mobileTitle : title}</span>
        </NavigationButton>
      )}
    >
      {(close) => <div ref={observeMenu}>{children(close)}</div>}
    </Popover>
  );
  return (
    <div
      className="responsive-navigation"
      onBlurCapture={({ target, relatedTarget }) => {
        // Kontejnerový dotaz může skrýt aktivní odkaz i spouštěč bez změny DOM.
        if (
          relatedTarget ||
          target.getClientRects().length ||
          (!trigger.current?.contains(target) && !inline.current?.contains(target))
        )
          return;
        queueMicrotask(() => {
          if (document.activeElement === document.body) focusVisibleNavigation();
        });
      }}
      data-in-header={mobile ? true : undefined}
      data-short={count <= 2 || undefined}
    >
      {mobile ? createPortal(menu, mobile) : menu}
      <div ref={inline} className="responsive-navigation-links">
        {children()}
      </div>
    </div>
  );
}
