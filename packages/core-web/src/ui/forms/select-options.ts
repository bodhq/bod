import { Children, Fragment, isValidElement, type ReactNode } from "react";

import { textMatcher } from "../search";

export interface SelectOption {
  value: string;
  label: string;
  shortLabel?: string;
  lang?: string;
  disabled: boolean;
  category?: string;
}

export interface SelectCategory {
  label: string;
  items: SelectOption[];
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
export function selectOptions(
  children: ReactNode,
  group?: { label?: string; disabled?: boolean; lang?: string },
): SelectOption[] {
  return Children.toArray(children).flatMap((child) => {
    if (
      !isValidElement<{
        children?: ReactNode;
        value?: string | number;
        disabled?: boolean;
        lang?: string;
        label?: string;
        "data-short-label"?: string;
        "data-category"?: string;
      }>(child)
    )
      return [];
    if (child.type === Fragment) return selectOptions(child.props.children, group);
    if (child.type === "optgroup") return selectOptions(child.props.children, child.props);
    if (child.type !== "option")
      throw new Error("Select accepts only option, optgroup and fragment elements.");
    const label = optionText(child.props.children);
    return [
      {
        value: String(child.props.value ?? label),
        label,
        disabled: !!(child.props.disabled || group?.disabled),
        lang: child.props.lang ?? group?.lang,
        shortLabel: child.props["data-short-label"]?.trim() || undefined,
        category: (child.props["data-category"] ?? group?.label)?.trim(),
      },
    ];
  });
}

export function selectCategories(options: SelectOption[]) {
  if (!options.some((item) => item.category)) return [];
  const groups = new Map<string, SelectCategory>([["", { label: "", items: [] }]]);
  for (const option of options) {
    const label = option.category || "";
    const group = groups.get(label) ?? { label, items: [] };
    group.items.push(option);
    groups.set(label, group);
  }
  return [...groups.values()].filter((group) => group.items.length);
}

export function matchesOption(item: SelectOption, query: string) {
  return textMatcher(query, "words")(item.category, item.label);
}
