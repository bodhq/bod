import type { ComponentPropsWithRef } from "react";

import { Check, SlidersHorizontal } from "lucide-react";

import { cn } from "../../utils";
import { Tooltip } from "../overlays/Tooltip";
import { Link } from "./Link";
import { MenuChevron } from "./MenuChevron";

type NavigationProps = Omit<ComponentPropsWithRef<"button">, "type"> & {
  disclosure?: boolean;
  // jen pro nabidku s aria-expanded, nikoli pro rozbaleni vetve stromu
  menuChevron?: boolean;
  tooltipSide?: "top" | "right" | "bottom" | "left";
} & (
    | { size: "default" | "inline"; children: React.ReactNode }
    | { size?: "icon" | "default" | "inline"; "aria-label": string }
  );

function navigationAppearance(size: NavigationProps["size"], className?: string) {
  return {
    "data-size": size,
    className: cn(size === "inline" ? "ui-link" : "nav-link ui-navigation-button", className),
  };
}

// pro prechod na detail nebo zpet, pro mistni akci pouzij NavigationButton. sirku nech podle
// textu, cely radek pouzij jen v seznamu cilu. zachovej href a fokus i pri zalomeni.
export function NavigationLink({ className, ...props }: ComponentPropsWithRef<typeof Link>) {
  return <Link {...props} {...navigationAppearance("default", className)} />;
}

// pro mistni akci jako otevreni nabidky, pro ulozeni pouzij Button. size="icon" vyzaduje aria-
// label, textovou variantu nech podle obsahu. cely radek vyhrad polozce seznamu, zachovej
// ovladani klavesami Enter a mezernik.
export function NavigationButton({
  className,
  title,
  size = "icon",
  disclosure,
  menuChevron,
  tooltipSide,
  children,
  tabIndex = 0,
  ...props
}: NavigationProps) {
  return (
    <Tooltip label={title} side={tooltipSide}>
      <button
        {...props}
        type="button"
        tabIndex={tabIndex}
        {...navigationAppearance(size, className)}
        data-disclosure={disclosure || undefined}
      >
        {children}
        {menuChevron && <MenuChevron />}
      </button>
    </Tooltip>
  );
}

// pro prepinani uprav rozlozeni na miste. popisek musi odpovidat nasledujici akci.
export function CustomizeButton({
  expanded,
  iconOnly,
  children,
  ...props
}: Pick<ComponentPropsWithRef<"button">, "ref" | "disabled" | "onClick"> & {
  expanded: boolean;
  iconOnly?: boolean;
  children: string;
}) {
  const Icon = expanded ? Check : SlidersHorizontal;
  if (iconOnly)
    return (
      <NavigationButton
        {...props}
        aria-label={children}
        title={children}
        disclosure
        aria-expanded={expanded}
      >
        <Icon aria-hidden="true" size={16} />
      </NavigationButton>
    );
  return (
    <NavigationButton {...props} size="default" disclosure aria-expanded={expanded}>
      <Icon aria-hidden="true" size={16} />
      {children}
    </NavigationButton>
  );
}
