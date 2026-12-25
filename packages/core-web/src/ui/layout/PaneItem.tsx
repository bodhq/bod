import type { ReactNode } from "react";

import { ChevronRight } from "lucide-react";

import { SelectionButton } from "../forms/SelectionButton";

// pro vyber detailu v navigaci MasterDetail uvnitr ui-selection-list.
// doplnky jsou pouze informacni, samostatne akce patri do detailu.
export function PaneItem({
  title,
  children,
  leading,
  trailing,
  selected,
  disabled,
  onSelect,
}: {
  title: ReactNode;
  children?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <li>
      <SelectionButton
        variant="list"
        data-pane-trigger
        data-pane-focus={selected || undefined}
        contentClassName="ui-pane-item"
        selected={selected}
        disabled={disabled}
        onClick={onSelect}
      >
        {leading}
        <span className="ui-stack">
          <strong>{title}</strong>
          {children}
        </span>
        {trailing}
        <ChevronRight size={16} aria-hidden="true" />
      </SelectionButton>
    </li>
  );
}
