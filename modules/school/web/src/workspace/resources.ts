import type { ResourceDefinition, WorkflowDefinition } from "@bod/core";

import * as schemas from "@bod/api-client/zod.gen";
import { defineResource, field, i18n as moduleI18n, requireValue } from "@bod/core";
import {
  BookOpen,
  CalendarDays,
  ContactRound,
  Focus,
  GraduationCap,
  ListChecks,
  Presentation,
  Split,
  UserCheck,
  UserRoundPlus,
  Users,
} from "lucide-react";

import { gradeCategory } from "../groups/grade-category";
import { groupCategory } from "../groups/membership";
import { registryResource } from "../registry/resource";

export const resources: ResourceDefinition[] = [
  registryResource,
  defineResource({
    id: "study_fields",
    module: "school",
    get title() {
      return moduleI18n.t("school:copy.fieldsOfStudy");
    },
    get description() {
      return moduleI18n.t("school:copy.fieldsOfStudyHint");
    },
    get createLabel() {
      return moduleI18n.t("school:copy.newFieldOfStudy");
    },
    icon: GraduationCap,
    path: "/api/v1/school/study-fields",
    itemPath: "/api/v1/school/study-fields/{id}",
    permission: "school.manage",
    keys: ["id"],
    fields: [
      field("code", { namespace: "school", key: "copy.code" }, "string", {
        required: true,
        maxLength: requireValue(schemas.zStudyFieldsCreate.shape.code.maxLength),
      }),
      field("is_active", { namespace: "school", key: "copy.active" }, "boolean", {
        defaultValue: true,
      }),
      field("name", { namespace: "school", key: "copy.name" }, "string", {
        required: true,
        maxLength: requireValue(schemas.zStudyFieldsCreate.shape.name.maxLength),
      }),
    ],
    readFields: ["code", "id", "is_active", "name"],
    createSchema: schemas.zStudyFieldsCreate,
    patchSchema: schemas.zStudyFieldsPatch,
  }),
  defineResource({
    id: "group_study_field_rules",
    module: "school",
    get title() {
      return moduleI18n.t("school:copy.assignmentByFieldOfStudy");
    },
    get description() {
      return moduleI18n.t("school:copy.assignmentByFieldOfStudyHint");
    },
    get createLabel() {
      return moduleI18n.t("school:copy.addFieldOfStudy");
    },
    icon: ListChecks,
    path: "/api/v1/school/group-study-field-rules",
    itemPath: "/api/v1/school/group-study-field-rules/{group_id}/{study_field_id}",
    permission: "school.manage",
    keys: ["group_id", "study_field_id"],
    fields: [
      field("group_id", { namespace: "school", key: "copy.group" }, "uuid", {
        required: true,
        reference: "teaching_groups",
      }),
      field("study_field_id", { namespace: "school", key: "copy.fieldOfStudy" }, "uuid", {
        required: true,
        reference: "study_fields",
      }),
    ],
    readFields: ["group_id", "study_field_id"],
    createSchema: schemas.zGroupStudyFieldRulesCreate,
  }),

  defineResource({
    id: "school_years",
    module: "school",
    get title() {
      return moduleI18n.t("school:copy.schoolYears");
    },
    get createLabel() {
      return moduleI18n.t("school:copy.newSchoolYear");
    },
    get description() {
      return moduleI18n.t("school:copy.setTheStartAndEndDatesOf");
    },
    icon: CalendarDays,
    path: "/api/v1/school/school-years",
    itemPath: "/api/v1/school/school-years/{id}",
    permission: "school.manage",
    keys: ["id"],
    fields: [
      field("name", { namespace: "school", key: "copy.name" }, "string", {
        required: true,
        maxLength: requireValue(schemas.zSchoolYearsCreate.shape.name.maxLength),
      }),
      field("starts_on", { namespace: "school", key: "copy.firstDayOfTheSchoolYear" }, "date", {
        required: true,
      }),
      field("ends_on", { namespace: "school", key: "copy.lastDayOfTheSchoolYear" }, "date", {
        required: true,
        exclusiveEnd: true,
      }),
    ],
    readFields: ["id", "name", "starts_on", "ends_on"],
    createSchema: schemas.zSchoolYearsCreate,
    patchSchema: schemas.zSchoolYearsPatch,
  }),
  defineResource({
    id: "specializations",
    module: "school",
    get title() {
      return moduleI18n.t("school:copy.specializations");
    },
    get description() {
      return moduleI18n.t("school:copy.specializationsHint");
    },
    get createLabel() {
      return moduleI18n.t("school:copy.newSpecialisation");
    },
    icon: Focus,
    path: "/api/v1/school/specializations",
    itemPath: "/api/v1/school/specializations/{id}",
    permission: "school.manage",
    keys: ["id"],
    fields: [
      field("study_field_id", { namespace: "school", key: "copy.fieldOfStudy" }, "uuid", {
        nullable: true,
        reference: "study_fields",
      }),
      field("code", { namespace: "school", key: "copy.code" }, "string", {
        required: true,
        maxLength: requireValue(schemas.zSpecializationsCreate.shape.code.maxLength),
      }),
      field("is_active", { namespace: "school", key: "copy.active" }, "boolean", {
        defaultValue: true,
      }),
      field("name", { namespace: "school", key: "copy.name" }, "string", {
        required: true,
        maxLength: requireValue(schemas.zSpecializationsCreate.shape.name.maxLength),
      }),
    ],
    readFields: ["study_field_id", "code", "id", "is_active", "name"],
    createSchema: schemas.zSpecializationsCreate,
    patchSchema: schemas.zSpecializationsPatch,
  }),
  defineResource({
    id: "classes",
    getCategory: gradeCategory,
    module: "school",
    get title() {
      return moduleI18n.t("school:copy.classes");
    },
    get createLabel() {
      return moduleI18n.t("school:copy.newClass");
    },
    get description() {
      return moduleI18n.t("school:copy.openAClassAndAddItsStudents");
    },
    icon: Presentation,
    path: "/api/v1/school/classes",
    itemPath: "/api/v1/school/classes/{id}",
    permission: "school.manage",
    keys: ["id"],
    fields: [
      field("grade_level", { namespace: "school", key: "copy.gradeLevel" }, "integer", {
        nullable: true,
        min: 1,
        max: 13,
      }),
      field("class_teacher_id", { namespace: "school", key: "copy.classTeacher" }, "uuid", {
        nullable: true,
        reference: "users",
        referenceKey: "person_id",
      }),
      field("name", { namespace: "school", key: "copy.name" }, "string", {
        required: true,
        maxLength: requireValue(schemas.zClassesCreate.shape.name.maxLength),
      }),
      field("school_year_id", { namespace: "school", key: "copy.schoolYear" }, "uuid", {
        required: true,
        reference: "school_years",
      }),
    ],
    readFields: ["class_teacher_id", "grade_level", "id", "name", "school_year_id"],
    createSchema: schemas.zClassesCreate,
    patchSchema: schemas.zClassesPatch,
  }),
  defineResource({
    id: "class_enrollments",
    module: "school",
    get title() {
      return moduleI18n.t("school:copy.classEnrollments");
    },
    get description() {
      return moduleI18n.t("school:copy.classEnrollmentsHint");
    },
    get createLabel() {
      return moduleI18n.t("school:copy.addStudent");
    },
    get emptyTitle() {
      return moduleI18n.t("school:copy.thereAreNoStudentsInThisClass");
    },
    icon: UserCheck,
    path: "/api/v1/school/class-enrollments",
    itemPath: "/api/v1/school/class-enrollments/{id}",
    permission: "school.manage",
    keys: ["id"],
    fields: [
      field("study_field_id", { namespace: "school", key: "copy.fieldOfStudy" }, "uuid", {
        nullable: true,
        reference: "study_fields",
      }),
      field("class_id", { namespace: "school", key: "copy.class" }, "uuid", {
        required: true,
        reference: "classes",
      }),
      field("specialization_id", { namespace: "school", key: "copy.specializations" }, "uuid", {
        nullable: true,
        reference: "specializations",
      }),
      field("student_id", { namespace: "school", key: "copy.student" }, "uuid", {
        required: true,
        reference: "users",
        referenceKey: "person_id",
      }),
      field("valid_from", { namespace: "school", key: "copy.validFrom" }, "date", {
        required: true,
      }),
      field("valid_to", { namespace: "school", key: "copy.lastValidDay" }, "date", {
        nullable: true,
        exclusiveEnd: true,
      }),
    ],
    readFields: [
      "study_field_id",
      "class_id",
      "id",
      "specialization_id",
      "student_id",
      "valid_from",
      "valid_to",
    ],
    createSchema: schemas.zClassEnrollmentsCreate,
    patchSchema: schemas.zClassEnrollmentsPatch,
  }),
  defineResource({
    id: "parent_students",
    module: "school",
    get title() {
      return moduleI18n.t("school:copy.parentsAndChildren");
    },
    get description() {
      return moduleI18n.t("school:copy.parentsAndChildrenHint");
    },
    get createLabel() {
      return moduleI18n.t("school:copy.linkParent");
    },
    icon: ContactRound,
    path: "/api/v1/school/parent-students",
    itemPath: "/api/v1/school/parent-students/{parent_id}/{student_id}",
    permission: "school.manage",
    keys: ["parent_id", "student_id"],
    fields: [
      field("parent_id", { namespace: "school", key: "copy.parent" }, "uuid", {
        required: true,
        reference: "users",
        referenceKey: "person_id",
      }),
      field("student_id", { namespace: "school", key: "copy.student" }, "uuid", {
        required: true,
        reference: "users",
        referenceKey: "person_id",
      }),
    ],
    readFields: ["parent_id", "student_id"],
    createSchema: schemas.zParentStudentsCreate,
  }),
  defineResource({
    id: "subjects",
    module: "school",
    get title() {
      return moduleI18n.t("school:copy.subjects");
    },
    get createLabel() {
      return moduleI18n.t("school:copy.newSubject");
    },
    get description() {
      return moduleI18n.t("school:copy.subjectsTaughtAtTheSchool");
    },
    icon: BookOpen,
    path: "/api/v1/school/subjects",
    itemPath: "/api/v1/school/subjects/{id}",
    permission: "school.manage",
    keys: ["id"],
    fields: [
      field("name", { namespace: "school", key: "copy.name" }, "string", {
        required: true,
        maxLength: requireValue(schemas.zSubjectsCreate.shape.name.maxLength),
      }),
      field("code", { namespace: "school", key: "copy.code" }, "string", {
        required: true,
        maxLength: requireValue(schemas.zSubjectsCreate.shape.code.maxLength),
      }),
      field("is_vocational", { namespace: "school", key: "copy.vocationalSubject" }, "boolean", {
        defaultValue: false,
      }),
    ],
    readFields: ["code", "id", "is_vocational", "name"],
    createSchema: schemas.zSubjectsCreate,
    patchSchema: schemas.zSubjectsPatch,
  }),
  defineResource({
    id: "group_divisions",
    module: "school",
    get title() {
      return moduleI18n.t("school:copy.classDivisions");
    },
    get createLabel() {
      return moduleI18n.t("school:copy.splitClass");
    },
    get description() {
      return moduleI18n.t("school:copy.divideAClassIntoSmallerTeachingGroups");
    },
    icon: Split,
    path: "/api/v1/school/group-divisions",
    itemPath: "/api/v1/school/group-divisions/{id}",
    permission: "school.manage",
    keys: ["id"],
    fields: [
      field("class_id", { namespace: "school", key: "copy.class" }, "uuid", {
        required: true,
        reference: "classes",
      }),
      field("effective_from", { namespace: "school", key: "copy.effectiveFrom" }, "date", {
        required: true,
      }),
      field("method", { namespace: "school", key: "copy.divisionMethod" }, "string", {
        required: true,
        options: ["alphabetical", "study_field", "specialization", "manual"],
      }),
      field("name", { namespace: "school", key: "copy.name" }, "string", {
        required: true,
        maxLength: requireValue(schemas.zGroupDivisionsCreate.shape.name.maxLength),
      }),
    ],
    readFields: ["class_id", "created_at", "created_by", "effective_from", "id", "method", "name"],
    createSchema: schemas.zGroupDivisionsCreate,
    patchSchema: schemas.zGroupDivisionsPatch,
  }),
  defineResource({
    id: "teaching_groups",
    getCategory: groupCategory,
    module: "school",
    get title() {
      return moduleI18n.t("school:copy.teachingGroups");
    },
    get createLabel() {
      return moduleI18n.t("school:copy.newGroup");
    },
    get description() {
      return moduleI18n.t("school:copy.groupsOfStudentsTaughtTogether");
    },
    icon: Users,
    path: "/api/v1/school/teaching-groups",
    itemPath: "/api/v1/school/teaching-groups/{id}",
    permission: "school.manage",
    keys: ["id"],
    fields: [
      field("description", { namespace: "school", key: "copy.description" }, "string", {
        nullable: true,
      }),
      field("division_id", { namespace: "school", key: "copy.classDivision" }, "uuid", {
        nullable: true,
        reference: "group_divisions",
      }),
      field("membership_mode", { namespace: "school", key: "copy.membershipMethod" }, "string", {
        required: true,
        options: ["class_enrollment", "explicit"],
      }),
      field("name", { namespace: "school", key: "copy.name" }, "string", {
        required: true,
        maxLength: requireValue(schemas.zTeachingGroupsCreate.shape.name.maxLength),
      }),
      field("position", { namespace: "school", key: "copy.order" }, "integer", { nullable: true }),
      field("school_year_id", { namespace: "school", key: "copy.schoolYear" }, "uuid", {
        required: true,
        reference: "school_years",
      }),
      field("source_class_id", { namespace: "school", key: "copy.sourceClass" }, "uuid", {
        nullable: true,
        reference: "classes",
      }),
    ],
    readFields: [
      "description",
      "division_id",
      "id",
      "membership_mode",
      "name",
      "position",
      "school_year_id",
      "source_class_id",
    ],
    createSchema: schemas.zTeachingGroupsCreate,
    patchSchema: schemas.zTeachingGroupsPatch,
  }),
  defineResource({
    id: "teaching_group_memberships",
    module: "school",
    get title() {
      return moduleI18n.t("school:copy.groupMemberships");
    },
    get description() {
      return moduleI18n.t("school:copy.groupMembershipsHint");
    },
    get createLabel() {
      return moduleI18n.t("school:copy.addStudentToGroup");
    },
    icon: UserRoundPlus,
    path: "/api/v1/school/teaching-group-memberships",
    itemPath: "/api/v1/school/teaching-group-memberships/{id}",
    permission: "school.manage",
    keys: ["id"],
    fields: [
      field("group_id", { namespace: "school", key: "copy.group" }, "uuid", {
        required: true,
        reference: "teaching_groups",
      }),
      field("origin", { namespace: "school", key: "copy.membershipSource" }, "string", {
        defaultValue: "manual",
        options: ["generated", "manual"],
      }),
      field("student_id", { namespace: "school", key: "copy.student" }, "uuid", {
        required: true,
        reference: "users",
        referenceKey: "person_id",
      }),
      field("valid_from", { namespace: "school", key: "copy.validFrom" }, "date", {
        required: true,
      }),
      field("valid_to", { namespace: "school", key: "copy.lastValidDay" }, "date", {
        nullable: true,
        exclusiveEnd: true,
      }),
    ],
    readFields: [
      "created_at",
      "created_by",
      "group_id",
      "id",
      "origin",
      "student_id",
      "valid_from",
      "valid_to",
    ],
    createSchema: schemas.zTeachingGroupMembershipsCreate,
    patchSchema: schemas.zTeachingGroupMembershipsPatch,
  }),
  defineResource({
    id: "group_specialization_rules",
    module: "school",
    get title() {
      return moduleI18n.t("school:copy.specialisationRules");
    },
    get description() {
      return moduleI18n.t("school:copy.specialisationRulesHint");
    },
    get createLabel() {
      return moduleI18n.t("school:copy.addSpecialisation");
    },
    icon: ListChecks,
    path: "/api/v1/school/group-specialization-rules",
    itemPath: "/api/v1/school/group-specialization-rules/{group_id}/{specialization_id}",
    permission: "school.manage",
    keys: ["group_id", "specialization_id"],
    fields: [
      field("group_id", { namespace: "school", key: "copy.group" }, "uuid", {
        required: true,
        reference: "teaching_groups",
      }),
      field("specialization_id", { namespace: "school", key: "copy.specializations" }, "uuid", {
        required: true,
        reference: "specializations",
      }),
    ],
    readFields: ["group_id", "specialization_id"],
    createSchema: schemas.zGroupSpecializationRulesCreate,
  }),
];
export const workflows: WorkflowDefinition[] = [
  {
    tone: "warning",
    ...{
      id: "divide",
      resourceId: "group_divisions",
      isAvailable: (row) => row.method !== "manual",
      defaults: (row) => (row.effective_from ? { effective_from: row.effective_from } : {}),
      get title() {
        return moduleI18n.t("school:copy.generateGroups");
      },
      path: "/api/v1/school/group-divisions/{division_id}/generate",
      method: "post",
      permission: "school.manage",
      get description() {
        return moduleI18n.t("school:copy.membershipIsCreatedUsingDivisionRulesRecalculation");
      },
      fields: [
        field(
          "confirm_recompute",
          { namespace: "school", key: "copy.iConfirmMembershipRecalculation" },
          "boolean",
          {
            defaultValue: false,
          },
        ),
        field("effective_from", { namespace: "school", key: "copy.effectiveFrom" }, "date", {
          required: true,
        }),
      ],
    },
    parse: (value) => schemas.zGenerateDivision.parse(value),
  },
];
