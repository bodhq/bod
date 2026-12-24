import type { ComponentPropsWithRef } from "react";

import { cn } from "../../utils";
import { Tooltip } from "../overlays/Tooltip";
import { Link } from "./Link";

type NavigationProps = Omit<ComponentPropsWithRef<"button">, "type"> & {
  disclosure?: boolean;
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
  tabIndex = 0,
  ...props
}: NavigationProps) {
  return (
    <Tooltip label={title}>
      <button
        {...props}
        type="button"
        tabIndex={tabIndex}
        {...navigationAppearance(size, className)}
        data-disclosure={disclosure || undefined}
      />
    </Tooltip>
  );
}
