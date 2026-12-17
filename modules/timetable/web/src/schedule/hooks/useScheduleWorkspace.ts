import {
  addDays,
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

import { scheduleQueries } from "../queries";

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
  const childKey = `bod:timetable:child:${user?.id ?? ""}`;
  const rememberedChild = useMemo(() => {
    try {
      return localStorage.getItem(childKey) ?? "";
    } catch {
      return "";
    }
  }, [childKey]);
  const childIds = children.data?.map((child) => child.student_id) ?? [];
  const student = parent
    ? (childIds.find((id) => id === requestedStudent) ??
      childIds.find((id) => id === rememberedChild) ??
      childIds[0] ??
      "")
    : requestedStudent;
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
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } })
      .connection;
    if (connection?.saveData || !navigator.onLine) return;
    const prepare = () => {
      for (const delta of [-7, 7]) {
        const next = addDays(start, delta);
        void cache.prefetchQuery({
          ...scheduleQueries.week(next, addDays(next, 7), student, true),
          staleTime: 30000,
        });
        void cache.prefetchQuery(scheduleQueries.bells(next));
      }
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
