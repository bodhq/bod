import type { ReactNode } from "react";

import { FilterX } from "lucide-react";

import { NavigationButton } from "../navigation/NavigationButton";

// pro navrat filtru na vychozi hodnoty, nikdy pro mazani zaznamu.
export function ClearFiltersButton({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <NavigationButton size="default" disabled={disabled} onClick={onClick}>
      <FilterX size={16} aria-hidden="true" />
      {children}
    </NavigationButton>
  );
}
