import { ArrowLeft } from "lucide-react";

import { NavigationButton } from "./NavigationButton";

// pro navrat v otevrenem pohledu. v uzke liste ponech popisek v napovede.
export function BackButton({
  label,
  iconOnly = false,
  ...props
}: {
  label: string;
  iconOnly?: boolean;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <NavigationButton
      {...props}
      size={iconOnly ? "icon" : "default"}
      aria-label={label}
      title={iconOnly ? label : undefined}
    >
      <ArrowLeft size={iconOnly ? 18 : 16} aria-hidden="true" />
      {!iconOnly && label}
    </NavigationButton>
  );
}
