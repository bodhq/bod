import type { LucideIcon } from "lucide-react";

import { useContext } from "react";

import { Tooltip } from "../overlays/Tooltip";
import { CommandNavigation, usePageCommands } from "./commands";
import { NavigationIconsOnly, ResponsiveNavigation } from "./ResponsiveNavigation";
import { useActiveNavigation } from "./useActiveNavigation";

export interface ViewOption {
  id: string;
  title: string;
  mobileTitle?: string;
  icon?: LucideIcon;
}

// pro hlavni pohledy agendy, pro podrizene adresy pouzij SubNavigation.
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
  const current = items.find((item) => item.id === value);
  const nav = useActiveNavigation(value, '[aria-pressed="true"]');
  const contextual = useContext(CommandNavigation);
  usePageCommands(
    contextual
      ? items
          .filter((item) => item.id !== value)
          .map((item) => ({
            ...item,
            run: () => onChange(item.id),
          }))
      : undefined,
  );
  const compactPreference = useContext(NavigationIconsOnly);

  return (
    <ResponsiveNavigation
      count={items.length}
      label={label}
      current={current?.title}
      mobileTitle={current?.mobileTitle}
    >
      {(close) => {
        const iconsOnly = !close && compactPreference && items.every((item) => item.icon);
        return (
          <nav
            ref={close ? undefined : nav}
            aria-label={label}
            className="nav-list"
            data-orientation={close ? "vertical" : "horizontal"}
            data-icons-only={iconsOnly || undefined}
          >
            {items.map(({ id, title, icon: Icon }) => (
              <Tooltip key={id} label={title} disabled={!iconsOnly} side="bottom">
                <button
                  tabIndex={0}
                  type="button"
                  className="nav-link"
                  aria-pressed={value === id}
                  aria-label={iconsOnly ? title : undefined}
                  data-initial-focus={close && value === id ? true : undefined}
                  onClick={() => {
                    close?.();
                    onChange(id);
                  }}
                >
                  {Icon && <Icon className="size-(--icon-control) shrink-0" aria-hidden="true" />}
                  <span className="nav-label">{title}</span>
                </button>
              </Tooltip>
            ))}
          </nav>
        );
      }}
    </ResponsiveNavigation>
  );
}
