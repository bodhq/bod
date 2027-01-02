import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ReactNode, type RefObject, useLayoutEffect, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { motionReduced } from "../motion";
import { NavigationButton } from "../navigation/NavigationButton";
import { observeListSize } from "../navigation/scroll-edges";

// jednoradkove filtry lze posunout i bez dotykoveho displeje nebo vodorovneho kolecka
export function ChoiceStrip({
  children,
  list,
}: {
  children: ReactNode;
  list: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  const [edges, setEdges] = useState({ start: false, end: false });
  useLayoutEffect(() => {
    const row = list.current;
    const frame = row?.parentElement;
    if (!row || !frame) return;
    const measure = () => {
      // porovnavame s celou dostupnou sirkou, aby sipky po rozsireni samy nedrzely preteceni
      const overflow = row.scrollWidth > frame.clientWidth + 1;
      const start = overflow && row.scrollLeft > 1;
      const end = overflow && row.scrollWidth - row.clientWidth - row.scrollLeft > 1;
      setEdges((old) => (old.start === start && old.end === end ? old : { start, end }));
    };
    measure();
    return observeListSize(row, measure, frame);
  }, [list]);
  const move = (direction: number) => {
    const row = list.current;
    if (!row) return;
    row.scrollBy({
      left: direction * row.clientWidth * 0.8,
      behavior: motionReduced() ? "instant" : "smooth",
    });
  };
  const overflow = edges.start || edges.end;
  return (
    <div className="ui-choice-strip">
      {overflow && (
        <NavigationButton
          aria-label={t("select.previousOptions")}
          aria-disabled={!edges.start}
          onClick={() => edges.start && move(-1)}
        >
          <ChevronLeft aria-hidden="true" />
        </NavigationButton>
      )}
      {children}
      {overflow && (
        <NavigationButton
          aria-label={t("select.nextOptions")}
          aria-disabled={!edges.end}
          onClick={() => edges.end && move(1)}
        >
          <ChevronRight aria-hidden="true" />
        </NavigationButton>
      )}
    </div>
  );
}
