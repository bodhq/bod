import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import type { accentOptions } from "../styles/accents";

import { Loader2 } from "lucide-react";
import { forwardRef } from "react";

import { cn } from "../../utils";
import { ControlCopy } from "../forms/ControlCopy";
import { Link } from "../navigation/Link";
import { Tooltip } from "../overlays/Tooltip";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary";
  tone?: "danger" | "warning" | "info" | "success";
  size?: "default" | "sm" | "lg" | "icon" | "tile";
  accent?: (typeof accentOptions)[number];
  isLoading?: boolean;
  isPressed?: boolean;
  contentClassName?: string;
  description?: ReactNode;
}

function buttonAppearance(
  variant: ButtonProps["variant"],
  size: ButtonProps["size"],
  className?: string,
  tone?: ButtonProps["tone"],
) {
  return {
    "data-variant": variant,
    "data-size": size,
    "data-tone": tone,
    className: cn("ui-button", className),
  };
}

// pro zmenu dat jako ulozeni, pro prechod pouzij NavigationLink. primarni akci ponech jednu,
// ostatni sekundarni. sirku urcuje obsah, cely radek vyhrad samostatne akci na uzke plose.
// zachovej fokus a pri odesilani nastav isLoading.
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    title,
    variant = "primary",
    tone,
    size = "default",
    accent,
    isLoading,
    isPressed,
    disabled,
    className,
    contentClassName,
    description,
    children,
    type = "button",
    tabIndex = 0,
    ...props
  },
  ref,
) {
  return (
    <Tooltip label={title}>
      <button
        {...props}
        ref={ref}
        type={type}
        tabIndex={tabIndex}
        disabled={disabled || isLoading}
        data-accent={size === "tile" ? accent : undefined}
        aria-busy={isLoading || undefined}
        data-description={description != null || undefined}
        aria-pressed={props["aria-pressed"] ?? isPressed}
        {...buttonAppearance(variant, size, className, tone)}
      >
        <span className={cn("button-content", contentClassName)}>
          {description != null ? (
            <ControlCopy label={children} description={description} />
          ) : (
            children
          )}
        </span>
        {/* zachovej vrstvu i pro dojezd po odpovedi, bez pridavani ikon k beznym akcim */}
        {isLoading !== undefined && (
          <span className="ui-button-pending" aria-hidden="true">
            <Loader2 className="animate-spin" />
          </span>
        )}
      </button>
    </Tooltip>
  );
});

// navigace a akce sdileji vzhled pri zachovani semantiky odkazu
// pro odkaz spoustejici ulohu jako zalozeni zaznamu. pro bezny detail pouzij NavigationLink.
// sirku nech podle textu, na mobilu dovol zalomeni a zachovej otevreni odkazu klavesnici.
export function ButtonLink({
  variant = "secondary",
  tone,
  size = "default",
  className,
  children,
  ...props
}: ComponentProps<typeof Link> & Pick<ButtonProps, "variant" | "size" | "tone">) {
  return (
    <Link {...props} {...buttonAppearance(variant, size, className, tone)}>
      <span className="button-content">{children}</span>
    </Link>
  );
}
