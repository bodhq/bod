import type { ReactNode } from "react";

import { ChevronRight } from "lucide-react";
import { createContext, Fragment, useContext } from "react";

import { useTranslation } from "../../i18n/runtime";
import { Link } from "./Link";

export interface PageBreadcrumbItem {
  title: string;
  href?: string;
}

const Breadcrumbs = createContext<PageBreadcrumbItem[]>([]);

// pro spolecnou cestu stranky, nevytvarej novy kontext v kazdem panelu.
export function BreadcrumbsProvider({
  items,
  children,
}: {
  items: PageBreadcrumbItem[];
  children: ReactNode;
}) {
  return <Breadcrumbs.Provider value={items}>{children}</Breadcrumbs.Provider>;
}

// pro cestu k nadrazenym strankam, pro sourozence pouzij SubNavigation.
export function PageBreadcrumbs({ currentTitle }: { currentTitle: string }) {
  const { t } = useTranslation();
  const items = useContext(Breadcrumbs);
  const hasCurrentCrumb = items.at(-1)?.title !== currentTitle;
  const trail = hasCurrentCrumb ? items : items.slice(0, -1);
  if (!trail.length) return null;

  return (
    <nav aria-label={t("nav.breadcrumbs")} className="page-breadcrumb">
      {trail.map((item, index) => (
        <Fragment key={JSON.stringify([item.href, item.title])}>
          {index > 0 && (
            <ChevronRight className="breadcrumb-separator" size={12} aria-hidden="true" />
          )}
          {hasCurrentCrumb && index === trail.length - 1 ? (
            <span aria-current="page">{item.title}</span>
          ) : item.href ? (
            <Link href={item.href}>{item.title}</Link>
          ) : (
            <span>{item.title}</span>
          )}
        </Fragment>
      ))}
    </nav>
  );
}
