import type { ReactElement } from "react";

import { Tooltip as Hint } from "@base-ui/react/tooltip";

import { PopupBounds } from "./PopupBounds";

export function Tooltip({
  label,
  children,
  disabled = false,
  side = "top",
}: {
  label: string;
  children: ReactElement;
  disabled?: boolean;
  side?: "top" | "right" | "bottom" | "left";
}) {
  return (
    <Hint.Root disabled={disabled}>
      <Hint.Trigger render={children} delay={360} />
      <Hint.Portal>
        <PopupBounds gap={8}>
          {(bounds) => (
            <Hint.Positioner {...bounds} className="ui-tooltip-positioner" side={side}>
              <Hint.Popup className="ui-tooltip">{label}</Hint.Popup>
            </Hint.Positioner>
          )}
        </PopupBounds>
      </Hint.Portal>
    </Hint.Root>
  );
}
