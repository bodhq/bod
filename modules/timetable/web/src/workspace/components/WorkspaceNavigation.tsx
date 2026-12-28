import type { ComponentProps } from "react";

import { Panel, SubNavigation } from "@bod/core";

// spolecny druhy stupen navigace planovace a dennich zmen
export function WorkspaceNavigation({ items, label }: ComponentProps<typeof SubNavigation>) {
  if (items.length < 2) return null;
  return (
    <Panel as="div" className="timetable-navigation">
      <SubNavigation label={label} items={items} showTitle={false} />
    </Panel>
  );
}
