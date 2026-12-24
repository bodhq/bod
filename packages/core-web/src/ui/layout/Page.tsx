import type { ComponentPropsWithRef, ReactNode } from "react";

import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { cn } from "../../utils";
import { playMotion } from "../motion";
import { CommandNavigation } from "../navigation/commands";
import { PageBreadcrumbs } from "../navigation/PageBreadcrumbs";
import { Panel, PanelHeader, PanelToolbar } from "./Panel";
import { resetPageScroll } from "./page-scroll";
import { observeBarHeight } from "./viewport";

const ModuleNavigationContext = createContext<(id: string, navigation: ReactNode | null) => void>(
  () => {},
);

export function useModuleNavigation() {
  return useContext(ModuleNavigationContext);
}

// pro samostatnou stranku, pro koren agendy pouzij ModuleLayout.
export function Page({ children, className, ...props }: ComponentPropsWithRef<"div">) {
  return (
    <div {...props} className={cn("app-page", className)}>
      {children}
    </div>
  );
}

export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}

// pro koren agendy s navigaci, variantu workspace pouzij pro souvisly editor. do oddilu patri
// Panel.
export function ModuleLayout({
  title,
  actions,
  navigation,
  children,
  className,
  showTitle = false,
  contentKey,
  variant = "page",
}: {
  title: string;
  actions?: ReactNode;
  navigation?: ReactNode;
  children?: ReactNode;
  className?: string;
  showTitle?: boolean;
  contentKey?: string;
  variant?: "page" | "wide" | "workspace";
}) {
  useDocumentTitle(title);
  const content = useRef<HTMLDivElement>(null);
  const topbar = useRef<HTMLElement>(null);
  const lastTab = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (contentKey === undefined) return;
    resetPageScroll(content.current);
    // pri prepinani zalozek zustava klavesnice na ovladaci
    const focused = document.activeElement;
    if (!focused?.closest(".module-topbar, .app-sidebar, dialog[open], [popover]"))
      content.current?.focus({ preventScroll: true });
    const bar = topbar.current;
    const before = lastTab.current;
    const current =
      bar?.querySelector<HTMLElement>('[aria-current="page"], [aria-pressed="true"]') ?? null;
    lastTab.current = current;
    if (!before || !current || before === current || !bar?.contains(before) || !content.current)
      return;
    // smer prechodu urcuje poradi sousednich zalozek
    const direction =
      before.nextElementSibling === current ? 1 : current.nextElementSibling === before ? -1 : 0;
    const motion = playMotion(
      content.current,
      [
        { opacity: 0.78, translate: `${direction * 6}px 0` },
        { opacity: 1, translate: "none" },
      ],
      "control",
      "enter",
    );
    return () => motion?.cancel();
  }, [contentKey]);
  useLayoutEffect(() => {
    const header = topbar.current;
    const main = header?.closest<HTMLElement>(".app-main");
    if (!header || !main) return;
    const mobile = main.parentElement?.querySelector(".mobile-shell-header");
    const stopHeader = observeBarHeight(main, header, "--module-bar-height");
    const stopMobile = mobile && observeBarHeight(main, mobile, "--mobile-bar-height");
    return () => {
      stopHeader();
      stopMobile?.();
    };
  }, []);
  const [registeredNavigation, setRegisteredNavigation] = useState<Record<string, ReactNode>>({});
  const registerNavigation = useCallback((id: string, value: ReactNode | null) => {
    setRegisteredNavigation((current) => {
      if (value === null) {
        if (!(id in current)) return current;
        const next = { ...current };
        delete next[id];
        return next;
      }
      return current[id] === value ? current : { ...current, [id]: value };
    });
  }, []);
  const navigations = useMemo(
    () => [
      ...(navigation ? [{ id: "provided", content: navigation }] : []),
      ...Object.entries(registeredNavigation).map(([id, content]) => ({
        id: `registered:${id}`,
        content,
      })),
    ],
    [navigation, registeredNavigation],
  );
  return (
    <div className="module-layout" data-layout={variant}>
      <header ref={topbar} className="module-topbar">
        <CommandNavigation.Provider value>
          {navigations.map(({ id, content }) => (
            <Fragment key={id}>{content}</Fragment>
          ))}
        </CommandNavigation.Provider>
      </header>
      <Page
        ref={content}
        tabIndex={contentKey === undefined ? undefined : -1}
        className={cn("module-layout-content", className)}
      >
        {showTitle ? (
          <PageHeader title={title} showBreadcrumbs={false} actions={actions} />
        ) : (
          <h1 className="sr-only">{title}</h1>
        )}
        <ModuleNavigationContext.Provider value={registerNavigation}>
          {!showTitle && actions && <PanelToolbar>{actions}</PanelToolbar>}
          {children}
        </ModuleNavigationContext.Provider>
      </Page>
    </div>
  );
}

// pro hlavni nazev stranky, podrazene nadpisy patri do PanelHeader.
export function PageHeader({
  title,
  description,
  actions,
  showBreadcrumbs = true,
  level = "h1",
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  showBreadcrumbs?: boolean;
  /** @deprecated zachovano kvuli kompatibilite se starsimi moduly */
  showAppActions?: boolean;
  level?: "h1" | "h2";
}) {
  return (
    <PanelHeader
      variant="page"
      title={title}
      description={description}
      level={level}
      context={showBreadcrumbs && <PageBreadcrumbs currentTitle={title} />}
      actions={actions}
    />
  );
}

// pro tematicky celek stranky, pro samotne odsazeni nevytvarej novou sekci.
export function Section({
  title,
  description,
  icon,
  actions,
  children,
  className,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Panel as="section" className={cn("ui-section", className)}>
      <div className="section-header">
        <PanelHeader title={title} description={description} icon={icon} />
      </div>
      <div className="section-content">
        {actions && <div className="section-actions">{actions}</div>}
        {children}
      </div>
    </Panel>
  );
}
