import { addDays } from "@bod/core";
import { useLayoutEffect, useRef, useState } from "react";

export function useWeek(today: string, initial: string, scope = "") {
  const [picked, setPicked] = useState<{ key: string; date: string }>();
  const first = initial > addDays(today, 6) ? addDays(today, 1) : today;
  const key = `${scope}:${today}`;
  const dates = Array.from({ length: 7 }, (_, index) => addDays(first, index));
  const selected = picked?.key === key && dates.includes(picked.date) ? picked.date : initial;
  const selectedRef = useRef<HTMLInputElement>(null);
  const focusDate = useRef<string | null>(null);
  const select = (date: string) => setPicked({ key, date });
  // po preskoku z mizejiciho tlacitka vratime fokus na vybrany den
  const jump = (date: string) => {
    focusDate.current = date;
    select(date);
  };
  useLayoutEffect(() => {
    if (focusDate.current === selected) selectedRef.current?.focus();
    focusDate.current = null;
  }, [selected]);
  return { dates, selected, select, jump, selectedRef };
}

export type OverviewWeek = ReturnType<typeof useWeek> & { counts: number[] };
