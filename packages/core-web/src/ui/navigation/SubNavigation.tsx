import { type NavItem, NavList } from "./NavList";

export function SubNavigation({ label, items }: { label: string; items: NavItem[] }) {
  if (items.length < 2) return null;
  return (
    <div className="ui-subnavigation">
      <NavList ariaLabel={label} items={items} orientation="horizontal" />
    </div>
  );
}
