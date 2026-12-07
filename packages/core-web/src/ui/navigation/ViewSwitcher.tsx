import type { LucideIcon } from "lucide-react";

import { useContext } from "react";

import { NavigationIconsOnly, ResponsiveNavigation } from "./ResponsiveNavigation";
import { useActiveNavigation } from "./useActiveNavigation";

export interface ViewOption {
  id: string;
  title: string;
  icon?: LucideIcon;
}

export function ViewSwitcher({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: ViewOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  const nav = useActiveNavigation(value, '[aria-pressed="true"]');
  const compactPreference = useContext(NavigationIconsOnly);
  const iconsOnly = compactPreference && items.every((item) => item.icon);
  return (
    <ResponsiveNavigation>
      <nav
        ref={nav}
        aria-label={label}
        className="nav-list"
        data-orientation="horizontal"
        data-icons-only={iconsOnly || undefined}
      >
        {items.map(({ id, title, icon: Icon }) => (
          <button
            tabIndex={0}
            type="button"
            key={id}
            className="nav-link"
            aria-pressed={value === id}
            aria-label={iconsOnly ? title : undefined}
            title={iconsOnly ? title : undefined}
            onClick={() => onChange(id)}
          >
            {Icon && <Icon className="size-[18px] shrink-0" aria-hidden="true" />}
            <span className="nav-label">{title}</span>
          </button>
        ))}
      </nav>
    </ResponsiveNavigation>
  );
}
