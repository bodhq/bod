import type { ReactNode } from "react";

import { useTranslation } from "../../i18n/runtime";
import { Skeleton } from "./Skeleton";

export function LoadingState({
  children,
  layout = "list",
  placeholder,
}: {
  children?: string;
  layout?: "list" | "detail" | "canvas" | "inline";
  placeholder?: ReactNode;
}) {
  const { t } = useTranslation();
  const Element = layout === "inline" && !placeholder ? "span" : "div";
  return (
    <>
      <span className="sr-only" role="status">
        {children ?? t("common.loading")}
      </span>
      <Element
        className="ui-loading"
        data-layout={placeholder ? "custom" : layout}
        aria-busy="true"
      >
        <Element className="ui-loading-placeholder" aria-hidden="true" inert>
          {placeholder ??
            (layout === "inline" ? (
              <Skeleton />
            ) : layout === "canvas" ? (
              <Skeleton variant="block" />
            ) : (
              Array.from({ length: layout === "detail" ? 1 : 3 }, (_, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: placeholdery maji pevne poradi a zadny vlastni stav
                <div className="ui-loading-row" key={index}>
                  <Skeleton variant="title" />
                  <div className="ui-loading-facts">
                    <Skeleton variant="badge" />
                    <Skeleton variant="badge" />
                  </div>
                  {layout === "detail" && <Skeleton />}
                </div>
              ))
            ))}
        </Element>
      </Element>
    </>
  );
}
