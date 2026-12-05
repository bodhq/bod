import { createElement, type ReactNode } from "react";

import { ScheduledLessonDetail } from "@/modules/classbook/components/ScheduledLessonDetail";
import { LessonDetailProvider } from "@/modules/timetable/components/LessonDetailContext";
// Development assembly. Distribution builds generate this file from packages/modules/manifest.json.

import { definition as classbook } from "@/modules/classbook/module";
import { definition as rooms } from "@/modules/rooms/module";
import { definition as school } from "@/modules/school/module";
import { definition as timetable } from "@/modules/timetable/module";
export const installedModules = [timetable, classbook, school, rooms];

export function LessonDetails({ children }: { children: ReactNode }) {
  return createElement(LessonDetailProvider, { lessonDetail: ScheduledLessonDetail, children });
}
