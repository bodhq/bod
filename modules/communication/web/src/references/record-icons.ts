import type { ReferencePreviewInput } from "@bod/api-client";

import {
  BookOpen,
  CalendarDays,
  CalendarSync,
  ClipboardList,
  FileCheck,
  GraduationCap,
  ListChecks,
} from "lucide-react";

export const recordIcons = {
  student_grades: GraduationCap,
  absence_excuse_requests: FileCheck,
  activity_versions: ListChecks,
  school_forms: ClipboardList,
  form_versions: ClipboardList,
  school_assignments: BookOpen,
  lesson_occurrences: CalendarDays,
  lesson_changes: CalendarSync,
  classbook_entries: BookOpen,
} satisfies Record<ReferencePreviewInput["source_type"], typeof BookOpen>;
