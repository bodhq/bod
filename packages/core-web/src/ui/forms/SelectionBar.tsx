import type { ReactNode } from "react";

import { X } from "lucide-react";

import { NavigationButton } from "../navigation/NavigationButton";

// rozsah vlevo, pocet a akce vpravo. zruseni vycisti i vyber mimo filtr.
export function SelectionBar({
  scope,
  summary,
  clearLabel,
  onClear,
  children,
}: {
  scope?: ReactNode;
  summary: string;
  clearLabel: string;
  onClear?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="ui-selection-bar">
      <div className="ui-selection-content">
        {scope}
        <div className="ui-selection-actions">
          <span role="status" aria-atomic="true">
            {summary}
          </span>
          <NavigationButton
            aria-label={clearLabel}
            title={clearLabel}
            disabled={!onClear}
            onClick={onClear}
          >
            <X aria-hidden="true" />
          </NavigationButton>
          {children}
        </div>
      </div>
    </div>
  );
}
