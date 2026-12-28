import { CircleHelp, Info } from "lucide-react";

import { NavigationButton } from "./NavigationButton";

// pro otevreni vysvetleni v dialogu. samotnou ikonu nech jen v uzke liste.
export function InfoButton({
  label,
  compact,
  guide,
  onClick,
}: {
  label: string;
  compact?: boolean;
  guide?: boolean;
  onClick: () => void;
}) {
  const Icon = guide ? CircleHelp : Info;
  return (
    <NavigationButton
      size={compact ? "icon" : "default"}
      aria-label={label}
      aria-haspopup="dialog"
      title={compact ? label : undefined}
      onClick={onClick}
    >
      <Icon size={18} aria-hidden="true" />
      {!compact && label}
    </NavigationButton>
  );
}
