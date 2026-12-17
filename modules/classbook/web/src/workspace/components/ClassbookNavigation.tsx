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

const icons: Record<string, LucideIcon> = {
  lessons: BookOpen,
  overview: ChartColumn,
  excuses: MessageSquare,
  students: ChartColumn,
  decide: ClipboardCheck,
  manage: SlidersHorizontal,
  check: ClipboardList,
};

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
        query.delete("absenceDay");
        return {
          title: view.id === "students" ? t("review.title") : view.title,
          href: `${pathname}?${query}`,
          icon: icons[view.id] ?? BookOpen,
          isActive: () => active === view.id,
        };
      })}
    />
  );
}
