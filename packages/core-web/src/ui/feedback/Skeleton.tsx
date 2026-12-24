import { memo } from "react";
import LibrarySkeleton from "react-loading-skeleton";

import { cn } from "../../utils";

// pro zastupny tvar pri prvnim nacteni, pri obnove ponech predchozi hodnotu.
export const Skeleton = memo(function Skeleton({
  variant = "text",
  className,
  count = 1,
  grouped = false,
}: {
  variant?: "text" | "title" | "value" | "badge" | "control" | "block" | "avatar";
  className?: string;
  count?: number;
  grouped?: boolean;
}) {
  if (grouped && count === 1) {
    return (
      <span
        aria-hidden="true"
        className={cn("ui-skeleton ui-skeleton-line", className)}
        data-variant={variant}
      />
    );
  }
  return (
    <span aria-hidden="true" className={cn("ui-skeleton", className)} data-variant={variant}>
      <LibrarySkeleton
        count={count}
        inline={count === 1}
        baseColor="var(--color-muted)"
        highlightColor="var(--theme-surface-hover)"
      />
    </span>
  );
});
