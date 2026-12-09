export const preferenceCodes = [
  "lunch_break",
  "minimize_gaps",
  "avoid_late_ends",
  "spread_subjects",
  "teacher_time",
  "prefer_near_office",
  "minimize_transfers",
  "prefer_home_room",
  "teaching_time",
  "prefer_room",
] as const;
export type PreferenceCode = (typeof preferenceCodes)[number];

export const scopedPreferences = new Set<PreferenceCode>([
  "lunch_break",
  "teacher_time",
  "prefer_near_office",
  "teaching_time",
  "prefer_room",
]);
