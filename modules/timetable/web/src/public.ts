export type { LessonDetailProps } from "./schedule/components/LessonDetailContext";

export { scheduleNames, teacherSurname } from "./grid/names";
export { getSchedule, materializeLesson } from "./schedule/api";
export { ScheduleLessonSummary } from "./schedule/components/ScheduleLessonSummary";

import { versionQueries } from "./planning/versions/queries";
import { scheduleQueries } from "./schedule/queries";
export const timetableQueries = { week: scheduleQueries.week, overview: versionQueries.overview };
