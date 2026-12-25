import type { ButtonProps } from "./Button";

import { Plus } from "lucide-react";

import { Button } from "./Button";

// pro vytvoreni zaznamu na miste, pro samostatnou stranku pouzij ButtonLink.
export function CreateButton({ children, ...props }: Omit<ButtonProps, "type" | "size" | "tone">) {
  return (
    <Button {...props}>
      <Plus aria-hidden="true" />
      {children}
    </Button>
  );
}
