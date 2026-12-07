import type { LessonDetailProps } from "./LessonDetailContext";

import { useClassbookLessonDetail } from "./LessonDetailContext";
import { ScheduleLessonSummary } from "./ScheduleLessonSummary";

export function ScheduleLessonDetail(props: LessonDetailProps) {
  const Detail = useClassbookLessonDetail();
  if (Detail) return <Detail {...props} />;
  const { lesson } = props;
  return <ScheduleLessonSummary lesson={lesson} />;
}
