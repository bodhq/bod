import { Panel, PanelHeader, usePanelContext } from "../layout/Panel";
import { CommandNavigation } from "./commands";
import { type NavItem, NavList } from "./NavList";

export function SubNavigation({
  label,
  items,
  description,
}: {
  label: string;
  items: NavItem[];
  description?: string;
}) {
  const insidePanel = usePanelContext();
  if (items.length < 2) return null;
  const navigation = (
    <CommandNavigation.Provider value>
      <NavList ariaLabel={label} items={items} orientation="horizontal" />
    </CommandNavigation.Provider>
  );
  return insidePanel ? (
    navigation
  ) : (
    <Panel className="ui-stack gap-3">
      <PanelHeader title={label} description={description} />
      {navigation}
    </Panel>
  );
}
