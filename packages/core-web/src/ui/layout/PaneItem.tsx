import type { ReactNode } from "react";

import { Check } from "lucide-react";

import { SelectionButton } from "../forms/SelectionButton";
import { ForwardIndicator } from "../navigation/ForwardIndicator";

// pro vyber detailu v navigaci MasterDetail uvnitr SelectionList.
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
        <span className="ui-stack" data-spacing="label">
          <strong>{title}</strong>
          {children}
        </span>
        {trailing}
        {selected ? <Check size={18} aria-hidden="true" /> : <ForwardIndicator />}
      </SelectionButton>
    </li>
  );
}
