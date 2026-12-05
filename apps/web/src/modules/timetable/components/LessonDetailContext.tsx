"use client";

import type { ScheduleLesson } from "@bod/api-client/types.gen";
import type { ComponentType, ReactNode } from "react";

import { createContext, useContext } from "react";

export interface LessonDetailProps {
  lesson: ScheduleLesson;
  student: string;
  schedule: ScheduleLesson[];
}

const LessonDetail = createContext<ComponentType<LessonDetailProps> | null>(null);
export function LessonDetailProvider({
  lessonDetail,
  children,
}: {
  lessonDetail?: ComponentType<LessonDetailProps>;
  children: ReactNode;
}) {
  return <LessonDetail.Provider value={lessonDetail ?? null}>{children}</LessonDetail.Provider>;
}
export function useClassbookLessonDetail() {
  return useContext(LessonDetail);
}
