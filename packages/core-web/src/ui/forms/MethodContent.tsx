import type { ReactNode } from "react";

import { ControlCopy } from "./ControlCopy";

// pro popis metody uvnitr ovladace, dalsi tlacitko do nej nevkladej.
export function MethodContent({
  icon,
  label,
  description,
  descriptionId,
  indicator,
}: {
  icon?: ReactNode;
  label: string;
  description?: ReactNode;
  descriptionId: string;
  indicator?: ReactNode;
}) {
  return (
    <span className="ui-selection-content">
      {icon}
      <span className="ui-choice-content">
        {description == null ? (
          label
        ) : (
          <ControlCopy label={label} description={description} descriptionId={descriptionId} />
        )}
      </span>
      {indicator}
    </span>
  );
}
