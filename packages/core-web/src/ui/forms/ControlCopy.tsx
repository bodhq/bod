import type { ReactNode } from "react";

// pro nazev a vysvetleni jedne volby, chybu pole predej do Field.
export function ControlCopy({
  label,
  description,
  descriptionId,
}: {
  label: ReactNode;
  description?: ReactNode;
  descriptionId?: string;
}) {
  return (
    <span className="ui-control-copy">
      <span>{label}</span>
      {description != null && description !== "" && (
        <span className="ui-control-description" id={descriptionId}>
          {description}
        </span>
      )}
    </span>
  );
}
