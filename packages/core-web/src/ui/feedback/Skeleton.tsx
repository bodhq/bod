import { memo } from "react";
import LibrarySkeleton from "react-loading-skeleton";

import { cn } from "../../utils";

export const Skeleton = memo(function Skeleton({
  variant = "text",
  className,
  count = 1,
}: {
  variant?: "text" | "title" | "badge" | "control" | "block" | "avatar";
  className?: string;
  count?: number;
}) {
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
