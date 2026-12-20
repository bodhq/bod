import {
  addDays,
  canPrefetch,
  isSchoolDate,
  monday,
  today,
  useAuthUser,
  usePermissions,
  useQueryValue,
} from "@bod/core";
import { useChildren } from "@bod/school";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";

import { prepareWeek, scheduleQueries } from "../queries";

export function childPreferenceKey(userId = "") {
  return `bod:timetable:child:${userId}`;
}

export function selectedChild(key: string, ids: string[], requested: string) {
  if (ids.includes(requested)) return requested;
  try {
    const saved = localStorage.getItem(key);
    if (saved && ids.includes(saved)) return saved;
  } catch {
    // pri zakazanem ulozisti pouzij prvni dostupne dite
  }
  return ids[0] ?? "";
}

export function useScheduleWorkspace() {
  const user = useAuthUser();
  const can = usePermissions();
  const cache = useQueryClient();
  const [view, setView] = useQueryValue("scheduleView", "week");
  const layout: "day" | "week" = view === "day" ? "day" : "week";
  const [variant, setVariant] = useQueryValue("scheduleVariant");
  const [requestedDay, setDay] = useQueryValue("den");
  const day = isSchoolDate(requestedDay) ? requestedDay : today();
  const shiftDay = (delta: number) => {
    // dalsi stisk muze prijit driv, nez router dokonci vykresleni predchoziho data
    const current = new URLSearchParams(window.location.search).get("den") ?? "";
    setDay(addDays(isSchoolDate(current) ? current : day, delta));
  };
  const start = monday(day);

  const [requestedStudent, setStudent] = useQueryValue("student");
  const { parent, children } = useChildren();
  const childKey = childPreferenceKey(user?.id);
  const student = useMemo(
    () =>
      parent
        ? selectedChild(
            childKey,
            children.data?.map((child) => child.student_id) ?? [],
            requestedStudent,
          )
        : requestedStudent,
    [parent, childKey, children.data, requestedStudent],
  );
  useEffect(() => {
    if (!parent || !student) return;
    if (student !== requestedStudent) setStudent(student, {}, { replace: true });
    try {
      localStorage.setItem(childKey, student);
    } catch {
      /* ulozeni preference nesmi blokovat rozvrh */
    }
  }, [parent, student, requestedStudent, setStudent, childKey]);
  const end = addDays(start, 7);
  const enabled = can("timetable.read") && (!parent || (can("profile.self.read") && !!student));
  const query = useQuery({
    ...scheduleQueries.week(start, end, student, true),
    enabled,
    staleTime: 30000,
  });
  const bellSchedule = useQuery({ ...scheduleQueries.bells(start), enabled });
  useEffect(() => {
    if (!enabled || !query.isSuccess || !bellSchedule.isSuccess) return;
    if (!canPrefetch()) return;
    const prepare = () => {
      for (const delta of [-7, 7]) prepareWeek(cache, addDays(start, delta), student);
    };
    if (window.requestIdleCallback) {
      const handle = window.requestIdleCallback(prepare);
      return () => window.cancelIdleCallback(handle);
    }
    prepare();
  }, [cache, enabled, start, student, query.isSuccess, bellSchedule.isSuccess]);
  return {
    user,
    view: layout,
    setView,
    regular: variant === "regular",
    setRegular: (regular: boolean) => setVariant(regular ? "regular" : ""),
    can,
    start,
    day,
    shiftDay,
    setDay,
    setStudent,
    student,
    parent,
    children,
    end,
    query,
    bellSchedule,
  };
}
