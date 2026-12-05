"use client";

import type { ButtonHTMLAttributes, ComponentProps } from "react";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { forwardRef } from "react";

import { cn } from "@/core/utils";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?:
    | "default"
    | "secondary"
    | "destructive"
    | "outline"
    | "ghost"
    | "muted"
    | "choice"
    | "link"
    | "success"
    | "warning"
    | "info";
  size?: "default" | "sm" | "lg" | "icon";
  isLoading?: boolean;
  isPressed?: boolean;
  contentClassName?: string;
}

function buttonAppearance(
  variant: ButtonProps["variant"],
  size: ButtonProps["size"],
  className?: string,
) {
  return {
    "data-variant": variant,
    "data-size": size,
    "data-depth": variant === "default" || variant === "destructive" ? "raised" : "flat",
    className: cn("ui-button", className),
  };
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "default",
    size = "default",
    isLoading = false,
    isPressed,
    disabled,
    className,
    contentClassName,
    children,
    type = "button",
    ...props
  },
  ref,
) {
  return (
    <button
      {...props}
      ref={ref}
      type={type}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      aria-pressed={props["aria-pressed"] ?? isPressed}
      {...buttonAppearance(variant, size, className)}
    >
      <span className={cn("button-content", contentClassName)}>
        {isLoading && <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />}
        {children}
      </span>
    </button>
  );
});

/** Navigation and actions share one appearance while keeping native link semantics. */
export function ButtonLink({
  variant = "outline",
  size = "default",
  className,
  children,
  ...props
}: ComponentProps<typeof Link> & Pick<ButtonProps, "variant" | "size">) {
  return (
    <Link {...props} {...buttonAppearance(variant, size, className)}>
      <span className="button-content">{children}</span>
    </Link>
  );
}
