import type { LucideIcon } from "lucide-react";

import { usePathname, useSearchParams } from "../../routing";

// pro druhou uroven nastaveni pouzij odkazy, aby pri odchodu fungovala ochrana rozpracovaneho formulare
export function useSettingsNavigation(
  sections: { id: string; title: string; icon: LucideIcon }[],
  parameter = "section",
  clear: string[] = [],
) {
  const pathname = usePathname();
  const params = useSearchParams();
  const requested = params.get(parameter);
  const active = sections.find(({ id }) => id === requested)?.id ?? sections[0]?.id;
  const items = sections.map(({ id, title, icon }) => {
    const query = new URLSearchParams(params);
    query.set(parameter, id);
    for (const key of clear) query.delete(key);
    return { title, icon, href: `${pathname}?${query}`, isActive: () => active === id };
  });
  return { active, items };
}
