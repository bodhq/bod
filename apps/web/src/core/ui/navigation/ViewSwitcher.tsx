"use client";

import type { LucideIcon } from "lucide-react";

import { useAppearanceStore } from "@/core/appearance/preferences";

import { ResponsiveNavigation } from "./ResponsiveNavigation";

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
  const compactPreference = useAppearanceStore((state) => state.tabsIconsOnly);
  const iconsOnly = compactPreference && items.every((item) => item.icon);
  return (
    <ResponsiveNavigation>
      <nav
        aria-label={label}
        className="nav-list"
        data-orientation="horizontal"
        data-icons-only={iconsOnly || undefined}
      >
        {items.map(({ id, title, icon: Icon }) => (
          <button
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
