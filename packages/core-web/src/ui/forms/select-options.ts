import { Children, Fragment, isValidElement, type ReactNode } from "react";

export interface SelectOption {
  value: string;
  label: string;
  lang?: string;
  disabled: boolean;
}

function optionText(children: ReactNode): string {
  return Children.toArray(children)
    .map((child) =>
      isValidElement<{ children?: ReactNode }>(child)
        ? optionText(child.props.children)
        : String(child),
    )
    .join("");
}

// deklarativni option zustava datem, do DOM se nevykresluje nativni nabidka
export function selectOptions(children: ReactNode): SelectOption[] {
  return Children.toArray(children).flatMap((child) => {
    if (
      !isValidElement<{
        children?: ReactNode;
        value?: string | number;
        disabled?: boolean;
        lang?: string;
      }>(child)
    )
      return [];
    if (child.type === Fragment) return selectOptions(child.props.children);
    if (child.type !== "option")
      throw new Error("Select accepts only option elements and fragments.");
    const label = optionText(child.props.children);
    return [
      {
        value: String(child.props.value ?? label),
        label,
        disabled: !!child.props.disabled,
        lang: child.props.lang,
      },
    ];
  });
}
