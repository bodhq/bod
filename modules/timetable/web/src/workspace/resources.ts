import type { ResourceDefinition, WorkflowDefinition } from "@bod/core";

import * as schemas from "@bod/api-client/zod.gen";
import { defineResource, field, i18n as moduleI18n } from "@bod/core";
import {
  ArrowRightLeft,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  CalendarOff,
  CalendarRange,
  Clock,
  Copy,
  GraduationCap,
  Layers,
  LayoutGrid,
  Link2,
  ListChecks,
  Repeat,
  SlidersHorizontal,
} from "lucide-react";

import { preferenceCodes } from "../planning/preferences/options";

export const resources: ResourceDefinition[] = [
  defineResource({
    id: "teaching_plans",
    module: "timetable",
    get title() {
      return moduleI18n.t("timetable:copy.teachingPlans");
    },
    get createLabel() {
      return moduleI18n.t("timetable:copy.newTeachingPlan");
    },
    get description() {
      return moduleI18n.t("timetable:copy.prepareTeachingForASchoolYearOne");
    },
    icon: BookOpen,
    path: "/api/v1/timetable/teaching-plans",
    itemPath: "/api/v1/timetable/teaching-plans/{id}",
    permission: "timetable.edit",
    keys: ["id"],
    fields: [
      field(
        "cycle_anchor_monday",
        { namespace: "timetable", key: "copy.firstMondayOfTheCycle2" },
        "date",
        { required: true },
      ),
      field("name", { namespace: "timetable", key: "copy.name" }, "string", {
        required: true,
        maxLength: schemas.zTeachingPlansCreate.shape.name.maxLength ?? undefined,
      }),
      field("school_year_id", { namespace: "timetable", key: "copy.schoolYear" }, "uuid", {
        required: true,
        reference: "school_years",
      }),
    ],
    readFields: [
      "created_at",
      "created_by",
      "cycle_anchor_monday",
      field("frozen_at", { namespace: "timetable", key: "copy.locked2" }, "date-time", {
        required: true,
        nullable: true,
      }),
      "id",
      "name",
      "school_year_id",
    ],
    createSchema: schemas.zTeachingPlansCreate,
    patchSchema: schemas.zTeachingPlansPatch,
  }),
  defineResource({
    id: "teaching_assignments",
    module: "timetable",
    get title() {
      return moduleI18n.t("timetable:copy.assignments");
    },
    get description() {
      return moduleI18n.t("timetable:copy.assignmentsHint");
    },
    get createLabel() {
      return moduleI18n.t("timetable:copy.assignTeaching");
    },
    icon: GraduationCap,
    path: "/api/v1/timetable/teaching-assignments",
    itemPath: "/api/v1/timetable/teaching-assignments/{id}",
    permission: "timetable.edit",
    keys: ["id"],
    fields: [
      field(
        "consecutive_periods",
        { namespace: "timetable", key: "copy.consecutivePeriodLength" },
        "integer",
        {
          required: true,
          defaultValue: 1,
          min: 1,
          max: 16,
        },
      ),
      field("group_id", { namespace: "timetable", key: "copy.group" }, "uuid", {
        required: true,
        reference: "teaching_groups",
      }),
      field(
        "required_room_type_code",
        { namespace: "timetable", key: "copy.requiredRoomType" },
        "string",
        {
          nullable: true,
          reference: "room_types",
          maxLength:
            schemas.zTeachingAssignmentsCreate.shape.required_room_type_code.unwrap().unwrap()
              .maxLength ?? undefined,
        },
      ),
      field(
        "preferred_start_position",
        { namespace: "timetable", key: "copy.preferredEarliestStartingPeriod" },
        "integer",
        {
          nullable: true,
          min: 1,
        },
      ),
      field("subject_id", { namespace: "timetable", key: "copy.subject" }, "uuid", {
        required: true,
        reference: "subjects",
      }),
      field("teacher_id", { namespace: "timetable", key: "copy.teacher3" }, "uuid", {
        required: true,
        reference: "users",
        referenceKey: "person_id",
      }),
      field("teaching_plan_id", { namespace: "timetable", key: "copy.teachingPlan" }, "uuid", {
        required: true,
        reference: "teaching_plans",
      }),
    ],
    readFields: [
      "consecutive_periods",
      "group_id",
      "id",
      "required_room_type_code",
      "preferred_start_position",
      "subject_id",
      "teacher_id",
      "teaching_plan_id",
    ],
    createSchema: schemas.zTeachingAssignmentsCreate,
    patchSchema: schemas.zTeachingAssignmentsPatch,
  }),
  defineResource({
    id: "teaching_cycle_weeks",
    module: "timetable",
    get title() {
      return moduleI18n.t("timetable:copy.weekTypes");
    },
    get createLabel() {
      return moduleI18n.t("timetable:copy.newWeekType2");
    },
    get description() {
      return moduleI18n.t("timetable:copy.nameTheAlternatingWeekTypesARegular");
    },
    icon: CalendarRange,
    path: "/api/v1/timetable/teaching-cycle-weeks",
    itemPath: "/api/v1/timetable/teaching-cycle-weeks/{id}",
    permission: "timetable.edit",
    keys: ["id"],
    fields: [
      field("code", { namespace: "timetable", key: "copy.code" }, "string", {
        required: true,
        maxLength: schemas.zTeachingCycleWeeksCreate.shape.code.maxLength ?? undefined,
      }),
      field("name", { namespace: "timetable", key: "copy.name" }, "string", {
        nullable: true,
        maxLength:
          schemas.zTeachingCycleWeeksCreate.shape.name.unwrap().unwrap().maxLength ?? undefined,
      }),
      field("position", { namespace: "timetable", key: "copy.order" }, "integer", {
        required: true,
      }),
      field("teaching_plan_id", { namespace: "timetable", key: "copy.teachingPlan" }, "uuid", {
        required: true,
        reference: "teaching_plans",
      }),
    ],
    readFields: ["code", "id", "name", "position", "teaching_plan_id"],
    createSchema: schemas.zTeachingCycleWeeksCreate,
    patchSchema: schemas.zTeachingCycleWeeksPatch,
  }),
  defineResource({
    id: "teaching_cycle_steps",
    module: "timetable",
    get title() {
      return moduleI18n.t("timetable:copy.cycleSequence");
    },
    get createLabel() {
      return moduleI18n.t("timetable:copy.addCycleStep");
    },
    get description() {
      return moduleI18n.t("timetable:copy.chooseTheOrderInWhichTheWeeks");
    },
    icon: Repeat,
    path: "/api/v1/timetable/teaching-cycle-steps",
    itemPath: "/api/v1/timetable/teaching-cycle-steps/{id}",
    permission: "timetable.edit",
    keys: ["id"],
    fields: [
      field("cycle_week_id", { namespace: "timetable", key: "copy.weekType" }, "uuid", {
        required: true,
        reference: "teaching_cycle_weeks",
      }),
      field("duration_weeks", { namespace: "timetable", key: "copy.numberOfWeeks" }, "integer", {
        defaultValue: 1,
      }),
      field("position", { namespace: "timetable", key: "copy.order" }, "integer", {
        required: true,
      }),
      field("teaching_plan_id", { namespace: "timetable", key: "copy.teachingPlan" }, "uuid", {
        required: true,
        reference: "teaching_plans",
      }),
    ],
    readFields: ["cycle_week_id", "duration_weeks", "id", "position", "teaching_plan_id"],
    createSchema: schemas.zTeachingCycleStepsCreate,
    patchSchema: schemas.zTeachingCycleStepsPatch,
  }),
  defineResource({
    id: "teaching_plan_calendar_weeks",
    module: "timetable",
    get title() {
      return moduleI18n.t("timetable:copy.weekCalendar");
    },
    get description() {
      return moduleI18n.t("timetable:copy.weekCalendarHint");
    },
    get createLabel() {
      return moduleI18n.t("timetable:copy.setTeachingWeek");
    },
    icon: CalendarDays,
    path: "/api/v1/timetable/teaching-plan-calendar-weeks",
    itemPath: "/api/v1/timetable/teaching-plan-calendar-weeks/{teaching_plan_id}/{week_starts_on}",
    permission: "timetable.edit",
    keys: ["teaching_plan_id", "week_starts_on"],
    fields: [
      field("cycle_week_id", { namespace: "timetable", key: "copy.weekType" }, "uuid", {
        required: true,
        reference: "teaching_cycle_weeks",
      }),
      field("is_override", { namespace: "timetable", key: "copy.manualException" }, "boolean", {
        defaultValue: false,
      }),
      field("teaching_plan_id", { namespace: "timetable", key: "copy.teachingPlan" }, "uuid", {
        required: true,
        reference: "teaching_plans",
      }),
      field("week_starts_on", { namespace: "timetable", key: "copy.mondayOfTheWeek" }, "date", {
        required: true,
      }),
    ],
    readFields: ["cycle_week_id", "is_override", "teaching_plan_id", "week_starts_on"],
    createSchema: schemas.zTeachingPlanCalendarWeeksCreate,
    patchSchema: schemas.zTeachingPlanCalendarWeeksPatch,
  }),
  defineResource({
    id: "teaching_plan_calendar_days",
    module: "timetable",
    get title() {
      return moduleI18n.t("timetable:copy.dayExceptions");
    },
    get description() {
      return moduleI18n.t("timetable:copy.dayExceptionsHint");
    },
    get createLabel() {
      return moduleI18n.t("timetable:copy.editTeachingDay");
    },
    icon: CalendarOff,
    path: "/api/v1/timetable/teaching-plan-calendar-days",
    itemPath: "/api/v1/timetable/teaching-plan-calendar-days/{teaching_plan_id}/{calendar_date}",
    permission: "timetable.edit",
    keys: ["teaching_plan_id", "calendar_date"],
    fields: [
      field("calendar_date", { namespace: "timetable", key: "copy.date" }, "date", {
        required: true,
      }),
      field("is_teaching_day", { namespace: "timetable", key: "copy.teachingDay" }, "boolean", {
        required: true,
      }),
      field("reason", { namespace: "timetable", key: "copy.reason" }, "string", { nullable: true }),
      field("teaching_plan_id", { namespace: "timetable", key: "copy.teachingPlan" }, "uuid", {
        required: true,
        reference: "teaching_plans",
      }),
    ],
    readFields: ["calendar_date", "is_teaching_day", "reason", "teaching_plan_id"],
    createSchema: schemas.zTeachingPlanCalendarDaysCreate,
    patchSchema: schemas.zTeachingPlanCalendarDaysPatch,
  }),
  defineResource({
    id: "teaching_assignment_weeks",
    module: "timetable",
    get title() {
      return moduleI18n.t("timetable:copy.weeklyRequirements");
    },
    get description() {
      return moduleI18n.t("timetable:copy.weeklyRequirementsHint");
    },
    get createLabel() {
      return moduleI18n.t("timetable:copy.setPeriodCount");
    },
    icon: ListChecks,
    path: "/api/v1/timetable/teaching-assignment-weeks",
    itemPath:
      "/api/v1/timetable/teaching-assignment-weeks/{teaching_assignment_id}/{cycle_week_id}",
    permission: "timetable.edit",
    keys: ["teaching_assignment_id", "cycle_week_id"],
    fields: [
      field("cycle_week_id", { namespace: "timetable", key: "copy.weekType" }, "uuid", {
        required: true,
        reference: "teaching_cycle_weeks",
      }),
      field("periods", { namespace: "timetable", key: "copy.lessonCount" }, "integer", {
        required: true,
      }),
      field(
        "teaching_assignment_id",
        { namespace: "timetable", key: "copy.teachingAssignment" },
        "uuid",
        {
          required: true,
          reference: "teaching_assignments",
        },
      ),
    ],
    readFields: ["cycle_week_id", "periods", "teaching_assignment_id"],
    createSchema: schemas.zTeachingAssignmentWeeksCreate,
    patchSchema: schemas.zTeachingAssignmentWeeksPatch,
  }),
  defineResource({
    id: "teaching_blocks",
    module: "timetable",
    get title() {
      return moduleI18n.t("timetable:copy.teachingBlocks");
    },
    get description() {
      return moduleI18n.t("timetable:copy.teachingBlocksHint");
    },
    get createLabel() {
      return moduleI18n.t("timetable:copy.newSharedBlock");
    },
    icon: Layers,
    path: "/api/v1/timetable/teaching-blocks",
    itemPath: "/api/v1/timetable/teaching-blocks/{id}",
    permission: "timetable.edit",
    keys: ["id"],
    fields: [
      field("cycle_week_id", { namespace: "timetable", key: "copy.weekType" }, "uuid", {
        required: true,
        reference: "teaching_cycle_weeks",
      }),
      field("name", { namespace: "timetable", key: "copy.name" }, "string", {
        required: true,
        maxLength: schemas.zTeachingBlocksCreate.shape.name.maxLength ?? undefined,
      }),
    ],
    readFields: ["cycle_week_id", "id", "name"],
    createSchema: schemas.zTeachingBlocksCreate,
    patchSchema: schemas.zTeachingBlocksPatch,
  }),
  defineResource({
    id: "teaching_block_members",
    module: "timetable",
    get title() {
      return moduleI18n.t("timetable:copy.blockMembership");
    },
    get description() {
      return moduleI18n.t("timetable:copy.blockMembershipHint");
    },
    get createLabel() {
      return moduleI18n.t("timetable:copy.addTeachingToBlock");
    },
    icon: Link2,
    path: "/api/v1/timetable/teaching-block-members",
    itemPath: "/api/v1/timetable/teaching-block-members/{block_id}/{teaching_assignment_id}",
    permission: "timetable.edit",
    keys: ["block_id", "teaching_assignment_id"],
    fields: [
      field("block_id", { namespace: "timetable", key: "copy.teachingBlock" }, "uuid", {
        required: true,
        reference: "teaching_blocks",
      }),
      field("cycle_week_id", { namespace: "timetable", key: "copy.weekType" }, "uuid", {
        required: true,
        reference: "teaching_cycle_weeks",
      }),
      field(
        "teaching_assignment_id",
        { namespace: "timetable", key: "copy.teachingAssignment" },
        "uuid",
        {
          required: true,
          reference: "teaching_assignments",
        },
      ),
    ],
    readFields: ["block_id", "cycle_week_id", "teaching_assignment_id"],
    createSchema: schemas.zTeachingBlockMembersCreate,
    patchSchema: schemas.zTeachingBlockMembersPatch,
  }),
  defineResource({
    id: "teacher_unavailability",
    module: "timetable",
    get title() {
      return moduleI18n.t("timetable:copy.teacherUnavailability");
    },
    get createLabel() {
      return moduleI18n.t("timetable:copy.addAbsence");
    },
    get description() {
      return moduleI18n.t("timetable:copy.timesWhenATeacherCannotHaveA");
    },
    icon: CalendarOff,
    path: "/api/v1/timetable/teacher-unavailability",
    itemPath: "/api/v1/timetable/teacher-unavailability/{id}",
    permission: "timetable.edit",
    keys: ["id"],
    fields: [
      field("teacher_id", { namespace: "timetable", key: "copy.teacher3" }, "uuid", {
        required: true,
      }),
      field("starts_at", { namespace: "timetable", key: "copy.starts" }, "date-time", {
        required: true,
      }),
      field("ends_at", { namespace: "timetable", key: "copy.ends" }, "date-time", {
        required: true,
      }),
      field("reason", { namespace: "timetable", key: "copy.reason" }, "string", { nullable: true }),
    ],
    readFields: ["teacher_id", "starts_at", "ends_at", "reason", "id"],
    listFields: ["teacher_id", "starts_at", "ends_at", "reason"],
    createSchema: schemas.zTeacherUnavailabilityCreate,
    patchSchema: schemas.zTeacherUnavailabilityPatch,
  }),
  defineResource({
    id: "time_grids",
    module: "timetable",
    get title() {
      return moduleI18n.t("timetable:copy.bellSchedule2");
    },
    get createLabel() {
      return moduleI18n.t("timetable:copy.newBellSchedule");
    },
    get description() {
      return moduleI18n.t("timetable:copy.bellsHint");
    },
    icon: Clock,
    path: "/api/v1/timetable/time-grids",
    itemPath: "/api/v1/timetable/time-grids/{id}",
    permission: "timetable.edit",
    keys: ["id"],
    fields: [
      field("name", { namespace: "timetable", key: "copy.name" }, "string", {
        required: true,
        maxLength: schemas.zTimeGridsCreate.shape.name.maxLength ?? undefined,
      }),
      field("description", { namespace: "timetable", key: "copy.description" }, "string", {
        nullable: true,
      }),
    ],
    readFields: [
      "description",
      field("frozen_at", { namespace: "timetable", key: "copy.locked2" }, "date-time", {
        required: true,
        nullable: true,
      }),
      "id",
      "name",
    ],
    createSchema: schemas.zTimeGridsCreate,
    patchSchema: schemas.zTimeGridsPatch,
  }),
  defineResource({
    id: "time_slots",
    module: "timetable",
    get title() {
      return moduleI18n.t("timetable:copy.periods");
    },
    get description() {
      return moduleI18n.t("timetable:copy.periodsHint");
    },
    get createLabel() {
      return moduleI18n.t("timetable:copy.addATeachingPeriod");
    },
    icon: Clock,
    path: "/api/v1/timetable/time-slots",
    itemPath: "/api/v1/timetable/time-slots/{id}",
    permission: "timetable.edit",
    keys: ["id"],
    fields: [
      field("end_time", { namespace: "timetable", key: "copy.to" }, "time", { required: true }),
      field("position", { namespace: "timetable", key: "copy.order" }, "integer", {
        required: true,
      }),
      field("start_time", { namespace: "timetable", key: "copy.from2" }, "time", {
        required: true,
      }),
      field("time_grid_id", { namespace: "timetable", key: "copy.bellSchedule2" }, "uuid", {
        required: true,
        reference: "time_grids",
      }),
    ],
    readFields: ["end_time", "id", "position", "start_time", "time_grid_id"],
    createSchema: schemas.zTimeSlotsCreate,
    patchSchema: schemas.zTimeSlotsPatch,
  }),
  defineResource({
    id: "timetable_versions",
    isLocked: (row) => row.status !== "draft",
    module: "timetable",
    get title() {
      return moduleI18n.t("timetable:copy.timetableVersions");
    },
    get description() {
      return moduleI18n.t("timetable:copy.timetableVersionsHint");
    },
    get createLabel() {
      return moduleI18n.t("timetable:copy.newTimetableDraft");
    },
    icon: Copy,
    path: "/api/v1/timetable/timetable-versions",
    itemPath: "/api/v1/timetable/timetable-versions/{id}",
    permission: "timetable.edit",
    keys: ["id"],
    fields: [
      field(
        "based_on_version_id",
        { namespace: "timetable", key: "copy.originalVersion" },
        "uuid",
        {
          nullable: true,
          reference: "timetable_versions",
        },
      ),
      field(
        "distance_model_id",
        { namespace: "timetable", key: "copy.roomTransferModel" },
        "uuid",
        {
          nullable: true,
          reference: "room_distance_models",
        },
      ),
      field("name", { namespace: "timetable", key: "copy.name" }, "string", {
        required: true,
        maxLength: schemas.zTimetableVersionsCreate.shape.name.maxLength ?? undefined,
      }),
      field("status", { namespace: "timetable", key: "copy.status" }, "string", {
        defaultValue: schemas.zTimetableVersionsCreate.shape.status.parse(undefined),
        options: schemas.zTimetableVersionsCreate.shape.status.unwrap().unwrap().options,
      }),
      field("teaching_plan_id", { namespace: "timetable", key: "copy.teachingPlan" }, "uuid", {
        required: true,
        reference: "teaching_plans",
      }),
      field("time_grid_id", { namespace: "timetable", key: "copy.bellSchedule2" }, "uuid", {
        required: true,
        reference: "time_grids",
      }),
      field("valid_from", { namespace: "timetable", key: "copy.validFrom" }, "date", {
        nullable: true,
      }),
      field("valid_to", { namespace: "timetable", key: "copy.lastValidDay" }, "date", {
        nullable: true,
        exclusiveEnd: true,
      }),
    ],
    readFields: [
      "based_on_version_id",
      "created_at",
      "created_by",
      "distance_model_id",
      "id",
      "name",
      field(
        moduleI18n.t("timetable:copy.publishedAt"),
        { namespace: "timetable", key: "copy.publishedAt" },
        "date-time",
        {
          required: true,
          nullable: true,
        },
      ),
      "status",
      "teaching_plan_id",
      "time_grid_id",
      "valid_from",
      "valid_to",
    ],
    createSchema: schemas.zTimetableVersionsCreate,
    patchSchema: schemas.zTimetableVersionsPatch,
  }),
  defineResource({
    id: "timetable_entries",
    module: "timetable",
    get title() {
      return moduleI18n.t("timetable:copy.timetableEntries");
    },
    get description() {
      return moduleI18n.t("timetable:copy.timetableEntriesHint");
    },
    get createLabel() {
      return moduleI18n.t("timetable:copy.placeLesson");
    },
    icon: LayoutGrid,
    path: "/api/v1/timetable/timetable-entries",
    itemPath: "/api/v1/timetable/timetable-entries/{id}",
    permission: "timetable.edit",
    keys: ["id"],
    fields: [
      field("cycle_week_id", { namespace: "timetable", key: "copy.weekType" }, "uuid", {
        required: true,
        reference: "teaching_cycle_weeks",
      }),
      field("day_of_week", { namespace: "timetable", key: "copy.dayOfTheWeek" }, "integer", {
        required: true,
      }),
      field("is_locked", { namespace: "timetable", key: "copy.lockedPlacement" }, "boolean", {
        defaultValue: false,
      }),
      field("room_id", { namespace: "timetable", key: "copy.room" }, "uuid", {
        nullable: true,
        reference: "rooms",
      }),
      field(
        "teaching_assignment_id",
        { namespace: "timetable", key: "copy.teachingAssignment" },
        "uuid",
        {
          required: true,
          reference: "teaching_assignments",
        },
      ),
      field("time_slot_id", { namespace: "timetable", key: "copy.period3" }, "uuid", {
        required: true,
        reference: "time_slots",
      }),
      field(
        "timetable_version_id",
        { namespace: "timetable", key: "copy.timetableVersion" },
        "uuid",
        {
          required: true,
          reference: "timetable_versions",
        },
      ),
    ],
    readFields: [
      "cycle_week_id",
      "day_of_week",
      "id",
      "is_locked",
      "room_id",
      "teaching_assignment_id",
      "time_slot_id",
      "timetable_version_id",
    ],
    createSchema: schemas.zTimetableEntriesCreate,
    patchSchema: schemas.zTimetableEntriesPatch,
    preparePatch: (value, previous) => ({ ...value, expected_state: previous }),
  }),
  defineResource({
    id: "timetable_preferences",
    getValue: (field, row) => {
      const code = preferenceCodes.find((value) => value === row.code);
      return field.name === "code" && code
        ? { label: moduleI18n.t(`timetable:priority.${code}`) }
        : undefined;
    },
    module: "timetable",
    get title() {
      return moduleI18n.t("timetable:copy.timetablePreferences");
    },
    get description() {
      return moduleI18n.t("timetable:copy.timetablePreferencesHint");
    },
    get createLabel() {
      return moduleI18n.t("timetable:copy.addTimetablePreference");
    },
    icon: SlidersHorizontal,
    path: "/api/v1/timetable/timetable-preferences",
    itemPath: "/api/v1/timetable/timetable-preferences/{id}",
    permission: "timetable.edit",
    keys: ["id"],
    fields: [
      field("code", { namespace: "timetable", key: "copy.code" }, "string", {
        required: true,
        options: [...preferenceCodes],
      }),
      field("parameters", { namespace: "timetable", key: "copy.ruleSettings" }, "object", {
        nullable: true,
      }),
      field(
        "timetable_version_id",
        { namespace: "timetable", key: "copy.timetableVersion" },
        "uuid",
        {
          required: true,
          reference: "timetable_versions",
        },
      ),
      field("weight", { namespace: "timetable", key: "copy.weight" }, "integer", {
        required: true,
      }),
    ],
    readFields: ["code", "id", "parameters", "timetable_version_id", "weight"],
    createSchema: schemas.zTimetablePreferencesCreate,
    patchSchema: schemas.zTimetablePreferencesPatch,
  }),
  defineResource({
    id: "lesson_occurrences",
    canDelete: () => false,
    module: "timetable",
    get title() {
      return moduleI18n.t("timetable:copy.lessonOccurrences");
    },
    get description() {
      return moduleI18n.t("timetable:copy.lessonOccurrencesHint");
    },
    get createLabel() {
      return moduleI18n.t("timetable:copy.addLessonOccurrence");
    },
    icon: CalendarCheck,
    path: "/api/v1/timetable/lesson-occurrences",
    itemPath: "/api/v1/timetable/lesson-occurrences/{id}",
    permission: "timetable.edit",
    keys: ["id"],
    fields: [
      field("scheduled_date", { namespace: "timetable", key: "copy.teachingDate" }, "date", {
        required: true,
      }),
      field("timetable_entry_id", { namespace: "timetable", key: "copy.timetableEntry" }, "uuid", {
        required: true,
        reference: "timetable_entries",
      }),
    ],
    readFields: ["id", "scheduled_date", "timetable_entry_id"],
    createSchema: schemas.zLessonOccurrencesCreate,
  }),
  defineResource({
    id: "lesson_changes",
    module: "timetable",
    get title() {
      return moduleI18n.t("timetable:copy.substitutions");
    },
    get description() {
      return moduleI18n.t("timetable:copy.substitutionsHint");
    },
    get createLabel() {
      return moduleI18n.t("timetable:copy.changeLesson");
    },
    icon: ArrowRightLeft,
    path: "/api/v1/timetable/lesson-changes",
    itemPath: "/api/v1/timetable/lesson-changes/{id}",
    permission: "timetable.substitute",
    keys: ["id"],
    fields: [
      field("change_type", { namespace: "timetable", key: "copy.change" }, "string", {
        required: true,
        options: schemas.zLessonChangesCreate.shape.change_type.options,
      }),
      field(
        "lesson_occurrence_id",
        { namespace: "timetable", key: "copy.lessonOccurrence" },
        "uuid",
        {
          required: true,
          reference: "lesson_occurrences",
        },
      ),
      field("note", { namespace: "timetable", key: "copy.note" }, "string", { nullable: true }),
      field("replacement_date", { namespace: "timetable", key: "copy.replacementDate" }, "date", {
        nullable: true,
      }),
      field(
        "replacement_room_id",
        { namespace: "timetable", key: "copy.replacementRoom" },
        "uuid",
        {
          nullable: true,
          reference: "rooms",
        },
      ),
      field(
        "replacement_teacher_id",
        { namespace: "timetable", key: "copy.replacementTeacher" },
        "uuid",
        {
          nullable: true,
          reference: "users",
          referenceKey: "person_id",
        },
      ),
      field(
        "replacement_time_slot_id",
        { namespace: "timetable", key: "copy.replacementPeriod" },
        "uuid",
        {
          nullable: true,
          reference: "time_slots",
        },
      ),
      field("room_changed", { namespace: "timetable", key: "copy.changeRoom" }, "boolean", {
        defaultValue: false,
      }),
    ],
    readFields: [
      "change_type",
      "created_at",
      "created_by",
      "id",
      "lesson_occurrence_id",
      "note",
      "replacement_date",
      "replacement_room_id",
      "replacement_teacher_id",
      "replacement_time_slot_id",
      "room_changed",
      "updated_at",
      "updated_by",
    ],
    createSchema: schemas.zLessonChangesCreate,
    patchSchema: schemas.zLessonChangesPatch,
  }),
];
export const workflows: WorkflowDefinition[] = [
  {
    tone: "warning",
    ...{
      id: "calendar",
      resourceId: "teaching_plans",
      isAvailable: (row) => !row.frozen_at,
      get title() {
        return moduleI18n.t("timetable:copy.regenerateCalendar");
      },
      path: "/api/v1/timetable/teaching-plans/{plan_id}/regenerate-calendar",
      method: "post",
      permission: "timetable.edit",
      get description() {
        return moduleI18n.t("timetable:copy.calculatedWeeksAreRegeneratedManualExceptionsRemain");
      },
      fields: [],
    },
    parse: (value) => value,
  },
  {
    tone: "success",
    ...{
      id: "publish",
      resourceId: "timetable_versions",
      isAvailable: (row) => row.status === "draft",
      get title() {
        return moduleI18n.t("timetable:copy.publishTimetable");
      },
      path: "/api/v1/timetable/timetable-versions/{version_id}/publish",
      method: "post",
      permission: "timetable.publish",
      get description() {
        return moduleI18n.t("timetable:copy.publishingMakesTeachingVisibleAndLocksIts");
      },
      fields: [],
    },
    parse: (value) => value,
  },
  {
    tone: "warning",
    ...{
      id: "close",
      resourceId: "timetable_versions",
      isAvailable: (row) => row.status === "published",
      get title() {
        return moduleI18n.t("timetable:copy.endValidity");
      },
      path: "/api/v1/timetable/timetable-versions/{version_id}/close",
      method: "post",
      permission: "timetable.publish",
      get description() {
        return moduleI18n.t("timetable:copy.theVersionIsArchivedOnTheSelected");
      },
      fields: [
        field("valid_to", { namespace: "timetable", key: "copy.lastValidDay" }, "date", {
          required: true,
          exclusiveEnd: true,
        }),
      ],
    },
    parse: (value) => schemas.zCloseVersion.parse(value),
  },
  {
    ...{
      id: "clone",
      resourceId: "timetable_versions",
      allowReadOnly: true,
      defaults: (row) => ({
        name: moduleI18n.t("timetable:copy.copy", {
          value0: String(row.name ?? moduleI18n.t("timetable:copy.timetable")),
        }),
        plan_name: moduleI18n.t("timetable:copy.newPlan", {
          value0: String(row.name ?? moduleI18n.t("timetable:copy.plan")),
        }),
      }),
      get title() {
        return moduleI18n.t("timetable:copy.createAnEditableCopy");
      },
      path: "/api/v1/timetable/timetable-versions/{version_id}/clone",
      method: "post",
      permission: "timetable.edit",
      get description() {
        return moduleI18n.t("timetable:copy.createsANewPlanAndDraftIncluding");
      },
      fields: [
        field("name", { namespace: "timetable", key: "copy.name" }, "string", {
          required: true,
          maxLength: schemas.zCloneCommand.shape.name.maxLength ?? undefined,
        }),
        field("plan_name", { namespace: "timetable", key: "copy.newPlanName" }, "string", {
          required: true,
          maxLength: schemas.zCloneCommand.shape.plan_name.maxLength ?? undefined,
        }),
      ],
    },
    parse: (value) => schemas.zCloneVersion.parse(value),
  },
];
