import { type ReactNode, useLayoutEffect, useState } from "react";

import { observeViewport } from "../layout/viewport";
import { popupGeometry } from "./popup-geometry";

// pro polohovani nabidek uvnitr portalu. mensi okraj pouzij jen u napovedy.
export function PopupBounds({
  gap,
  children,
}: {
  gap?: number;
  children: (props: ReturnType<typeof popupGeometry>) => ReactNode;
}) {
  const [bounds, setBounds] = useState(() => popupGeometry(undefined, gap));
  useLayoutEffect(() => {
    const measure = () => {
      const next = popupGeometry(getComputedStyle(document.documentElement), gap);
      setBounds((previous) => {
        const a = previous.collisionPadding;
        const b = next.collisionPadding;
        return previous.sideOffset === next.sideOffset &&
          a.left === b.left &&
          a.right === b.right &&
          a.top === b.top &&
          a.bottom === b.bottom
          ? previous
          : next;
      });
    };
    measure();
    return observeViewport(measure);
  }, [gap]);
  return children(bounds);
}
