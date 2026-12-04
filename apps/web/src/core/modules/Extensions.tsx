"use client";

import type { ComponentType, ReactNode } from "react";
import type { LessonDetailProps } from "./contracts";

import { createContext, useContext } from "react";

const LessonDetail = createContext<ComponentType<LessonDetailProps> | null>(null);
export function ModuleExtensions({
  lessonDetail,
  children,
}: {
  lessonDetail?: ComponentType<LessonDetailProps>;
  children: ReactNode;
}) {
  return <LessonDetail.Provider value={lessonDetail ?? null}>{children}</LessonDetail.Provider>;
}
export function useLessonDetailExtension() {
  return useContext(LessonDetail);
}
