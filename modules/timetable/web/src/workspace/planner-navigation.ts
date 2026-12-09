import { i18n as moduleI18n } from "@bod/core";
import {
  CalendarDays,
  Check,
  ClipboardList,
  Clock,
  Copy,
  GraduationCap,
  Layers,
  Settings,
  Users,
} from "lucide-react";

export const defaultPlannerStep = "prepare";
export const phases = [
  {
    id: "prepare",
    get title() {
      return moduleI18n.t("timetable:copy.preparation");
    },
    titleKey: "planner.phase.prepare",
    icon: ClipboardList,
    ids: ["prepare", "plans", "cycle", "groups", "teaching", "setup", "blocks", "calendar"],
  },
  {
    id: "versions",
    get title() {
      return moduleI18n.t("timetable:copy.buildTheTimetable");
    },
    titleKey: "planner.phase.versions",
    icon: Layers,
    ids: ["versions", "preferences"],
  },
  {
    id: "review",
    get title() {
      return moduleI18n.t("timetable:copy.checkAndPublish");
    },
    titleKey: "planner.phase.review",
    icon: Check,
    ids: ["review"],
  },
] as const;
export const preparationTasks = [
  { id: "plans", descriptionKey: "planner.task.plans" },
  { id: "cycle", descriptionKey: "planner.task.cycle" },
  { id: "groups", descriptionKey: "planner.task.groups" },
  { id: "teaching", descriptionKey: "planner.task.teaching" },
  { id: "setup", descriptionKey: "planner.task.setup" },
] as const;
export const preparationOrder = [...preparationTasks.map((task) => task.id), "versions", "review"];

export function plannerPhase(step: string) {
  return phases.findIndex((phase) => (phase.ids as readonly string[]).includes(step));
}

export const steps = [
  {
    id: "prepare",
    categoryKey: "planner.category.prepare",
    get title() {
      return moduleI18n.t("timetable:copy.preparation");
    },
    titleKey: "planner.step.prepare",
    icon: ClipboardList,
  },
  {
    id: "plans",
    categoryKey: "planner.category.plans",
    get title() {
      return moduleI18n.t("timetable:copy.teachingPlan");
    },
    titleKey: "planner.step.plans",
    icon: CalendarDays,
  },
  {
    id: "cycle",
    categoryKey: "planner.category.cycle",
    get title() {
      return moduleI18n.t("timetable:copy.teachingWeeks");
    },
    titleKey: "planner.step.cycle",
    icon: Copy,
  },
  {
    id: "groups",
    categoryKey: "planner.category.groups",
    get title() {
      return moduleI18n.t("timetable:copy.classesAndTeachingGroups");
    },
    titleKey: "planner.step.groups",
    icon: Users,
  },
  {
    id: "teaching",
    categoryKey: "planner.category.teaching",
    get title() {
      return moduleI18n.t("timetable:copy.assignmentsAndLessonCounts");
    },
    titleKey: "planner.step.teaching",
    icon: GraduationCap,
  },
  {
    id: "setup",
    categoryKey: "planner.category.setup",
    get title() {
      return moduleI18n.t("timetable:copy.bellSchedule2");
    },
    titleKey: "planner.step.setup",
    icon: Clock,
  },
  {
    id: "versions",
    categoryKey: "planner.category.versions",
    get title() {
      return moduleI18n.t("timetable:copy.buildTheTimetable");
    },
    titleKey: "planner.step.versions",
    icon: Layers,
  },
  {
    id: "blocks",
    categoryKey: "planner.category.blocks",
    get title() {
      return moduleI18n.t("timetable:copy.parallelLessons");
    },
    titleKey: "planner.step.blocks",
    icon: Users,
  },
  {
    id: "preferences",
    categoryKey: "planner.category.preferences",
    get title() {
      return moduleI18n.t("timetable:copy.preferences");
    },
    titleKey: "planner.step.preferences",
    icon: Settings,
  },
  {
    id: "calendar",
    categoryKey: "planner.category.calendar",
    get title() {
      return moduleI18n.t("timetable:copy.calendarAndExceptions");
    },
    titleKey: "planner.step.calendar",
    icon: CalendarDays,
  },
  {
    id: "review",
    categoryKey: "planner.category.review",
    get title() {
      return moduleI18n.t("timetable:copy.checkAndPublish");
    },
    titleKey: "planner.step.review",
    icon: Check,
  },
] as const;
export const sections: Record<string, { ids: string[] }> = {
  prepare: { ids: [] },
  blocks: { ids: [] },
  groups: { ids: [] },
  plans: { ids: ["teaching_plans"] },
  cycle: { ids: ["teaching_cycle_weeks", "teaching_cycle_steps"] },
  teaching: { ids: ["teaching_assignments"] },
  versions: { ids: ["timetable_entries"] },
  review: { ids: ["timetable_entries"] },
  preferences: { ids: ["timetable_preferences"] },
  setup: { ids: ["time_grids"] },
  calendar: { ids: ["teaching_plan_calendar_days", "teaching_plan_calendar_weeks"] },
};
