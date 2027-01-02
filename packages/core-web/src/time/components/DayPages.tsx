import type { ReactNode } from "react";

import { Fragment, useMemo, useState } from "react";

import { MoreRows } from "../../ui/navigation/LoadMore";
import { clampPageOffset } from "../../ui/navigation/Pagination";
import { schoolDay } from "../school";

// jedna stranka vzdy obsahuje cele dny ve skolnim casovem pasmu
// pro listovani obsahem po dnech, pro prosty vypis pouzij DateText.
export function DayPages<T>({
  items,
  instant,
  label,
  children,
}: {
  items: readonly T[];
  instant: (item: T) => string | null;
  label: string;
  children: (day: string, items: T[]) => ReactNode;
}) {
  const [offset, setOffset] = useState(0);
  const days = useMemo(() => {
    const grouped = new Map<string, T[]>();
    for (const item of items) {
      const time = instant(item);
      const day = time ? schoolDay(time) : "";
      const group = grouped.get(day);
      if (group) group.push(item);
      else grouped.set(day, [item]);
    }
    return [...grouped];
  }, [items, instant]);
  const size = 5;
  const start = clampPageOffset(offset, days.length, size);
  const page = days.slice(0, start + size);
  return (
    <>
      {page.map(([day, entries]) => (
        <Fragment key={day}>{children(day, entries)}</Fragment>
      ))}
      <MoreRows
        label={label}
        total={days.length}
        offset={start}
        pageSize={size}
        onChange={setOffset}
      />
    </>
  );
}
