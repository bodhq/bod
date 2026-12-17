import type { ReactElement } from "react";

import { Tooltip as Hint } from "@base-ui/react/tooltip";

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
        <Hint.Positioner
          className="ui-tooltip-positioner"
          side={side}
          sideOffset={8}
          collisionPadding={8}
        >
          <Hint.Popup className="ui-tooltip">{label}</Hint.Popup>
        </Hint.Positioner>
      </Hint.Portal>
    </Hint.Root>
  );
}
