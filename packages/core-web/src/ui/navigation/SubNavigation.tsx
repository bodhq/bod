import { Panel, PanelHeader, usePanelContext } from "../layout/Panel";
import { CommandNavigation } from "./commands";
import { type NavItem, NavList } from "./NavList";

// pro druhou uroven navigace uved rovnocenne cile s vlastnim href a isActive.
// dalsi radu nevkladej, pro filtrovani dat na miste pouzij ChoiceGroup.
// na uzke plose ponech rozbaleni nabidky a fokus na NavList.
export function SubNavigation({
  label,
  items,
  description,
  showTitle = true,
}: {
  label: string;
  items: NavItem[];
  description?: string;
  showTitle?: boolean;
}) {
  const insidePanel = usePanelContext();
  if (items.length < 2) return null;
  const navigation = (
    <CommandNavigation.Provider value>
      <NavList
        className="ui-sub-navigation"
        ariaLabel={label}
        items={items}
        orientation="horizontal"
      />
    </CommandNavigation.Provider>
  );
  return insidePanel ? (
    navigation
  ) : (
    <Panel stack="compact">
      {showTitle && <PanelHeader title={label} description={description} />}
      {navigation}
    </Panel>
  );
}
