import type { ReactNode } from "react";

import { ChevronLeft, ChevronRight } from "lucide-react";

import { NavigationButton } from "../../ui/navigation/NavigationButton";

// pro posun obdobi s vyberem data nebo rozsahu mezi sipkami
export function PeriodNavigator({
  before,
  after,
  step,
  shortcuts,
  children,
}: {
  before: string;
  after: string;
  step: (direction: -1 | 1) => void;
  shortcuts?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="day-selector">
      <div className="day-navigator ui-field-actions">
        <NavigationButton
          aria-label={before}
          title={before}
          aria-keyshortcuts={shortcuts ? "PageUp" : undefined}
          onClick={() => step(-1)}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </NavigationButton>
        {children}
        <NavigationButton
          aria-label={after}
          title={after}
          aria-keyshortcuts={shortcuts ? "PageDown" : undefined}
          onClick={() => step(1)}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </NavigationButton>
      </div>
    </div>
  );
}
