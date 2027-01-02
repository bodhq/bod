import type { ComponentProps } from "react";
import type { classbookViews } from "../navigation";

import { NavList, usePathname, useSearchParams, useTranslation } from "@bod/core";
import {
  BookOpen,
  ChartColumn,
  ClipboardCheck,
  ClipboardList,
  type LucideIcon,
  MessageSquare,
  SlidersHorizontal,
} from "lucide-react";

const titles = {
  lessons: "tabs.lessons",
  students: "tabs.students",
  decide: "tabs.decide",
  check: "tabs.check",
  manage: "tabs.manage",
  overview: "tabs.overview",
  excuses: "tabs.excuses",
} as const;

const icons: Record<keyof typeof titles, LucideIcon> = {
  lessons: BookOpen,
  overview: ChartColumn,
  excuses: MessageSquare,
  students: ChartColumn,
  decide: ClipboardCheck,
  manage: SlidersHorizontal,
  check: ClipboardList,
};

// pro prechod mezi castmi tridnice, filtry ponech u dat.
export function ClassbookNavigation({
  views,
  active,
  label,
  onNavigate,
}: {
  views: ReturnType<typeof classbookViews>;
  active: string;
  label: string;
  onNavigate?: ComponentProps<typeof NavList>["onNavigate"];
}) {
  const { t } = useTranslation("classbook");
  const pathname = usePathname();
  const params = useSearchParams();
  if (views.length < 2) return null;
  return (
    <NavList
      ariaLabel={label}
      orientation="horizontal"
      onNavigate={onNavigate}
      items={views.map((view) => {
        const query = new URLSearchParams(params.toString());
        query.set("view", view.id);
        query.delete("request");
        query.delete("record");
        query.delete("section");
        if (view.id !== "manage") query.delete("evidence");
        query.delete("absenceDay");
        return {
          id: view.id,
          title:
            view.id === "decide"
              ? t("copy.excuseRequests")
              : view.id === "check" || view.id === "manage" || view.id === "students"
                ? t(titles[view.id])
                : view.title,
          mobileTitle: t(titles[view.id]),
          href: `${pathname}?${query}`,
          icon: icons[view.id],
          isActive: () => active === view.id,
        };
      })}
    />
  );
}
