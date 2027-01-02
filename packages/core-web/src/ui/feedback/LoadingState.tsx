import type { ReactNode } from "react";

import { useTranslation } from "../../i18n/runtime";
import { RecordRow } from "../layout/RecordRow";
import { Skeleton } from "./Skeleton";

// pro cekani bez znameho rozlozeni, pro znamy tvar pouzij Skeleton.
export function LoadingState({
  children,
  layout = "pending",
  placeholder,
}: {
  children?: string;
  layout?: "pending" | "list" | "detail" | "canvas" | "field" | "inline";
  placeholder?: ReactNode;
}) {
  const { t } = useTranslation();
  const showLabel = layout === "pending" && !placeholder && !!children;
  const Element = layout === "inline" && !placeholder ? "span" : "div";
  return (
    <>
      <span className={showLabel ? "ui-loading-status" : "sr-only"} role="status">
        {children ?? t("common.loading")}
      </span>
      <Element
        className="ui-loading"
        data-layout={placeholder ? "custom" : layout}
        aria-busy="true"
      >
        <Element className="ui-loading-placeholder" aria-hidden="true" inert>
          {placeholder ??
            (layout === "pending" ? (
              <Skeleton variant="title" />
            ) : layout === "inline" ? (
              <Skeleton />
            ) : layout === "field" ? (
              <>
                <Skeleton variant="value" />
                <Skeleton variant="control" />
              </>
            ) : layout === "canvas" ? (
              <Skeleton variant="block" />
            ) : (
              <ul className="ui-plain-list">
                {Array.from({ length: layout === "detail" ? 1 : 3 }, (_, index) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: placeholdery maji pevne poradi a zadny vlastni stav
                  <RecordRow key={index} pending>
                    {layout === "detail" && <Skeleton />}
                  </RecordRow>
                ))}
              </ul>
            ))}
        </Element>
      </Element>
    </>
  );
}
