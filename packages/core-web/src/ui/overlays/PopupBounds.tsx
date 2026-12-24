import { type ReactNode, useLayoutEffect, useState } from "react";

import { observeViewport, viewportInsets } from "../layout/viewport";

type Insets = ReturnType<typeof viewportInsets>;

// uvnitr portalu se okraje sleduji jen po dobu otevreni nabidky
// pro omezeni prekryvu na dostupnou plochu, bezny obsah ponech v toku stranky.
export function PopupBounds({
  gap,
  children,
}: {
  gap: number;
  children: (props: { collisionPadding: Insets; sideOffset: number }) => ReactNode;
}) {
  const [padding, setPadding] = useState<Insets>({ top: gap, bottom: gap, left: gap, right: gap });
  useLayoutEffect(() => {
    const measure = () => {
      const next = viewportInsets(getComputedStyle(document.documentElement), gap);
      setPadding((old) =>
        old.left === next.left &&
        old.right === next.right &&
        old.top === next.top &&
        old.bottom === next.bottom
          ? old
          : next,
      );
    };
    measure();
    return observeViewport(measure);
  }, [gap]);
  return children({ collisionPadding: padding, sideOffset: 8 });
}
