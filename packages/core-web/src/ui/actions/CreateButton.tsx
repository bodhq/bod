import type { LucideIcon } from "lucide-react";
import type { ButtonProps } from "./Button";

import { Plus } from "lucide-react";

import { Button } from "./Button";

// pro vytvoreni zaznamu na miste, pro samostatnou stranku pouzij ButtonLink.
// akce vedle pole v uzke liste muze skryt text, pristupny nazev zustava na tlacitku
export function CreateButton({
  children,
  icon: Icon = Plus,
  ...props
}: Omit<ButtonProps, "type" | "size" | "tone"> & { icon?: LucideIcon }) {
  const label = typeof children === "string" ? children : undefined;
  return (
    <Button data-create={label ? true : undefined} aria-label={label} title={label} {...props}>
      <Icon aria-hidden="true" />
      {label ? <span>{label}</span> : children}
    </Button>
  );
}
