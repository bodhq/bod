import type { ScheduleLesson } from "@bod/api-client/types.gen";
import type { ComponentType, ReactNode } from "react";
import type { ScheduleEntity } from "../entities";

import { useExtension } from "@bod/core";
import { createContext, useContext } from "react";

export interface LessonDetailProps {
  lesson: ScheduleLesson;
  student: string;
  schedule: ScheduleLesson[];
  targets?: (ScheduleEntity & { open: () => void })[];
}

const LessonDetail = createContext<ComponentType<LessonDetailProps> | null>(null);
export function LessonDetailProvider({
  lessonDetail,
  children,
}: {
  lessonDetail?: ComponentType<LessonDetailProps>;
  children: ReactNode;
}) {
  const extension = useExtension<ComponentType<LessonDetailProps>>("timetable.lesson-detail");
  return (
    <LessonDetail.Provider value={lessonDetail ?? extension ?? null}>
      {children}
    </LessonDetail.Provider>
  );
}
export function useClassbookLessonDetail() {
  return useContext(LessonDetail);
}
