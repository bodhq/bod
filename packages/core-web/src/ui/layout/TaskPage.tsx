import { ArrowLeft } from "lucide-react";
import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import { useTranslation } from "../../i18n/runtime";
import { NavigationButton } from "../navigation/NavigationButton";
import { Page, PageHeader } from "./Page";
import { Panel } from "./Panel";
import { resetPageScroll } from "./page-scroll";

const TaskTarget = createContext<RefObject<HTMLDivElement | null> | null>(null);

// jednou v hlavni plose aplikace. puvodni seznam zustava pripojeny vcetne filtru.
export function TaskOutlet({ children }: { children: ReactNode }) {
  const target = useRef<HTMLDivElement>(null);
  return (
    <TaskTarget.Provider value={target}>
      <div ref={target} className="ui-task-outlet" />
      {children}
    </TaskTarget.Provider>
  );
}

type TaskProps = {
  open?: boolean;
  title: string;
  description?: string;
  busy?: boolean;
  onClose: () => void;
  contentKey?: string | number;
  children: ReactNode;
};

// pro import, rozsahly editor nebo pruvodce ze vsech vstupu. kratka uprava patri do
// Dialog. onClose chrani rozepsana data, contentKey oznacuje krok, nikoli hodnoty poli.
export function TaskPage({ open = true, ...props }: TaskProps) {
  return open ? <ActiveTask {...props} /> : null;
}

function ActiveTask({ title, description, busy, onClose, contentKey, children }: TaskProps) {
  const { t } = useTranslation();
  const target = useContext(TaskTarget);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const page = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const outlet = target?.current;
    if (!outlet) return;
    const main = outlet.parentElement;
    const previousPage = outlet.lastElementChild;
    const trigger = document.activeElement;
    const top = main?.scrollTop ?? 0;
    const windowTop = window.scrollY;
    setHost(outlet);
    return () => {
      queueMicrotask(() => {
        if (!main?.isConnected || outlet.lastElementChild !== previousPage) return;
        if (trigger instanceof HTMLElement && trigger !== document.body && trigger.isConnected) {
          trigger.focus({ preventScroll: true });
        } else if (document.activeElement === document.body) {
          main.focus({ preventScroll: true });
        }
        main.scrollTop = top;
        if (window.scrollY !== windowTop) window.scrollTo({ top: windowTop, behavior: "instant" });
      });
    };
  }, [target]);

  const focused = useRef<{ host: HTMLElement | null; key: TaskProps["contentKey"] } | null>(null);
  useLayoutEffect(() => {
    const current = page.current;
    if (!current || (focused.current?.host === host && focused.current.key === contentKey)) return;
    focused.current = { host, key: contentKey };
    resetPageScroll(current);
    current.focus({ preventScroll: true });
  }, [host, contentKey]);

  const content = (
    <Page ref={page} tabIndex={-1} role="region" aria-label={title}>
      <div>
        <NavigationButton size="default" disabled={busy} onClick={onClose}>
          <ArrowLeft size={18} aria-hidden="true" />
          {t("common.returnToPage")}
        </NavigationButton>
      </div>
      <PageHeader title={title} description={description} showBreadcrumbs={false} />
      <Panel className="ui-stack">{children}</Panel>
    </Page>
  );
  return host ? createPortal(content, host) : target ? null : content;
}
