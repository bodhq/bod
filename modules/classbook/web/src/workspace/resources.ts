import type { ResourceDefinition, WorkflowDefinition } from "@bod/core";

import * as schemas from "@bod/api-client/zod.gen";
import { dateLabel, defineResource, field, i18n as moduleI18n } from "@bod/core";
import { ClipboardCheck, MessageSquare, NotebookPen, UserCheck, Users } from "lucide-react";

import { attendanceRecordValue } from "../attendance/attendance";
import { excuseRequestValue } from "../excuses/excuse-status";

export const resources: ResourceDefinition[] = [
  defineResource({
    id: "classbook_entries",
    labelReferences: ["subjects", "teaching_groups"],
    getCategory: (row, references) => references.subjects?.[String(row.subject_id)],
    getLabel: (row, references) =>
      [
        references?.subjects?.[String(row.subject_id)],
        references?.teaching_groups?.[String(row.group_id)],
        row.starts_at ? dateLabel(String(row.starts_at), true) : row.topic,
      ]
        .filter(Boolean)
        .join(" / "),
    canDelete: (row) => row.status !== "signed",
    canEditField: (row, field) =>
      row.status !== "signed" || ["topic", "note", "correction_reason"].includes(field.name),
    module: "classbook",
    get title() {
      return moduleI18n.t("classbook:copy.classRegisterRecords");
    },
    get description() {
      return moduleI18n.t("classbook:copy.classRegisterRecordsHint");
    },
    get createLabel() {
      return moduleI18n.t("classbook:copy.recordTeaching");
    },
    icon: NotebookPen,
    path: "/api/v1/classbook/classbook-entries",
    itemPath: "/api/v1/classbook/classbook-entries/{id}",
    permission: "classbook.manage",
    keys: ["id"],
    fields: [
      field(
        "correction_reason",
        { namespace: "classbook", key: "copy.reasonForCorrectingTheSignedRecord" },
        "string",
        {
          nullable: true,
          patchOnly: true,
          maxLength:
            schemas.zClassbookEntriesPatch.shape.correction_reason.unwrap().unwrap().maxLength ??
            undefined,
        },
      ),
      field("actual_room_id", { namespace: "classbook", key: "copy.actualRoom" }, "uuid", {
        nullable: true,
        reference: "rooms",
      }),
      field("actual_teacher_id", { namespace: "classbook", key: "copy.teacher" }, "uuid", {
        required: true,
        reference: "users",
        referenceKey: "person_id",
      }),
      field("ends_at", { namespace: "classbook", key: "copy.ends" }, "date-time", {
        required: true,
      }),
      field("group_id", { namespace: "classbook", key: "copy.group" }, "uuid", {
        required: true,
        reference: "teaching_groups",
      }),
      field(
        "lesson_occurrence_id",
        { namespace: "classbook", key: "copy.lessonOccurrence" },
        "uuid",
        {
          nullable: true,
          reference: "lesson_occurrences",
        },
      ),
      field("note", { namespace: "classbook", key: "copy.note" }, "string", { nullable: true }),
      field("starts_at", { namespace: "classbook", key: "copy.starts" }, "date-time", {
        required: true,
      }),
      field("status", { namespace: "classbook", key: "copy.status" }, "string", {
        defaultValue: "draft",
        options: ["draft", "signed"],
      }),
      field("subject_id", { namespace: "classbook", key: "copy.subject" }, "uuid", {
        required: true,
        reference: "subjects",
      }),
      field("topic", { namespace: "classbook", key: "copy.teachingTopic" }, "string", {
        nullable: true,
      }),
    ],
    readFields: [
      "actual_room_id",
      "actual_teacher_id",
      "created_at",
      "created_by",
      "ends_at",
      "group_id",
      "id",
      "lesson_occurrence_id",
      "note",
      field("signed_at", { namespace: "classbook", key: "copy.signed2" }, "date-time", {
        required: true,
        nullable: true,
      }),
      field("signed_by", { namespace: "classbook", key: "copy.signedBy" }, "uuid", {
        required: true,
        nullable: true,
      }),
      "starts_at",
      "status",
      "subject_id",
      "topic",
      "updated_at",
      "updated_by",
    ],
    createSchema: schemas.zClassbookEntriesCreate,
    patchSchema: schemas.zClassbookEntriesPatch,
    preparePatch: (value, previous) => ({ ...value, expected_updated_at: previous.updated_at }),
  }),
  defineResource({
    id: "classbook_participants",
    module: "classbook",
    get title() {
      return moduleI18n.t("classbook:copy.studentsInLessons");
    },
    get description() {
      return moduleI18n.t("classbook:copy.studentsInLessonsHint");
    },
    get createLabel() {
      return moduleI18n.t("classbook:copy.addStudentToLesson");
    },
    icon: Users,
    path: "/api/v1/classbook/classbook-participants",
    itemPath: "/api/v1/classbook/classbook-participants/{classbook_entry_id}/{student_id}",
    permission: "classbook.manage",
    keys: ["classbook_entry_id", "student_id"],
    fields: [
      field(
        "classbook_entry_id",
        { namespace: "classbook", key: "copy.classRegisterEntry" },
        "uuid",
        {
          required: true,
          reference: "classbook_entries",
        },
      ),
      field("student_id", { namespace: "classbook", key: "copy.student" }, "uuid", {
        required: true,
        reference: "users",
        referenceKey: "person_id",
      }),
    ],
    readFields: ["classbook_entry_id", "student_id"],
    createSchema: schemas.zClassbookParticipantsCreate,
  }),
  defineResource({
    id: "attendance_records",
    listFields: ["student_id", "classbook_entry_id", "status"],
    getValue: attendanceRecordValue,
    module: "classbook",
    get title() {
      return moduleI18n.t("classbook:copy.attendance3");
    },
    get createLabel() {
      return moduleI18n.t("classbook:copy.recordAttendance");
    },
    get description() {
      return moduleI18n.t("classbook:copy.checkStudentPresenceLateArrivalsAndAbsences");
    },
    icon: UserCheck,
    path: "/api/v1/classbook/attendance-records",
    itemPath: "/api/v1/classbook/attendance-records/{id}",
    permission: "classbook.manage",
    keys: ["id"],
    fields: [
      field("classbook_entry_id", { namespace: "classbook", key: "copy.teaching" }, "uuid", {
        required: true,
        reference: "classbook_entries",
      }),
      field(
        "late_minutes",
        { namespace: "classbook", key: "copy.lateArrivalInMinutes" },
        "integer",
        { nullable: true },
      ),
      field("missed_minutes", { namespace: "classbook", key: "copy.missedMinutes" }, "integer", {
        nullable: true,
      }),
      field("note", { namespace: "classbook", key: "copy.note" }, "string", { nullable: true }),
      field("status", { namespace: "classbook", key: "copy.participationAndAbsence" }, "string", {
        required: true,
        options: ["present", "absent", "late", "released_early"],
      }),
      field("student_id", { namespace: "classbook", key: "copy.student" }, "uuid", {
        required: true,
        reference: "users",
        referenceKey: "person_id",
      }),
    ],
    readFields: [
      "classbook_entry_id",
      field("excuse_reason", { namespace: "classbook", key: "review.reason" }, "string", {
        required: true,
        nullable: true,
      }),
      field("excused_at", { namespace: "classbook", key: "copy.excusedOn" }, "date-time", {
        required: true,
        nullable: true,
      }),
      field("excused_by", { namespace: "classbook", key: "copy.excusedBy" }, "uuid", {
        required: true,
        nullable: true,
        reference: "users",
      }),
      field("unexcused_at", { namespace: "classbook", key: "audit.unexcusedAt" }, "date-time", {
        required: true,
        nullable: true,
      }),
      field("unexcused_by", { namespace: "classbook", key: "audit.unexcusedBy" }, "uuid", {
        required: true,
        nullable: true,
        reference: "users",
      }),
      "id",
      field("is_excused", { namespace: "classbook", key: "review.status" }, "boolean", {
        required: true,
      }),
      "late_minutes",
      "missed_minutes",
      "note",
      field("recorded_at", { namespace: "classbook", key: "copy.recorded2" }, "date-time", {
        required: true,
      }),
      field("recorded_by", { namespace: "classbook", key: "copy.recordedBy" }, "uuid", {
        required: true,
        reference: "users",
      }),
      "status",
      "student_id",
      "updated_at",
    ],
    createSchema: schemas.zAttendanceRecordsCreate,
    patchSchema: schemas.zAttendanceRecordsPatch,
  }),
  defineResource({
    id: "absence_excuse_requests",
    listFields: ["student_id", "reason", "status"],
    getValue: excuseRequestValue,
    canDelete: () => false,
    canCreate: false,
    module: "classbook",
    get createLabel() {
      return moduleI18n.t("classbook:copy.newExcuseNote");
    },
    get description() {
      return moduleI18n.t("classbook:copy.excuseRequestsAndDecisionsForIndividualLessons");
    },
    icon: MessageSquare,
    get title() {
      return moduleI18n.t("classbook:copy.excuseRequests2");
    },
    path: "/api/v1/classbook/absence-excuse-requests",
    itemPath: "/api/v1/classbook/absence-excuse-requests/{id}",
    permission: "classbook.manage",
    keys: ["id"],
    fields: [
      field("reason", { namespace: "classbook", key: "copy.reason" }, "string", { required: true }),
      field("requested_by", { namespace: "classbook", key: "copy.applicant" }, "uuid", {
        required: true,
        reference: "users",
      }),
      field("status", { namespace: "classbook", key: "copy.status" }, "string", {
        defaultValue: "open",
        options: ["open", "closed", "withdrawn"],
      }),
      field("student_id", { namespace: "classbook", key: "copy.student" }, "uuid", {
        required: true,
        reference: "users",
        referenceKey: "person_id",
      }),
    ],
    readFields: [
      field("closed_at", { namespace: "classbook", key: "copy.closed" }, "date-time", {
        required: true,
        nullable: true,
      }),
      "created_at",
      "id",
      "reason",
      "requested_by",
      "status",
      "student_id",
      "updated_at",
    ],
    createSchema: schemas.zAbsenceExcuseRequestsCreate,
    patchSchema: schemas.zAbsenceExcuseRequestsPatch,
  }),
  defineResource({
    id: "absence_excuse_items",
    canDelete: () => false,
    module: "classbook",
    get title() {
      return moduleI18n.t("classbook:copy.excuseRequestItems");
    },
    get description() {
      return moduleI18n.t("classbook:copy.excuseRequestItemsHint");
    },
    get createLabel() {
      return moduleI18n.t("classbook:copy.addAbsenceToExcuseRequest");
    },
    icon: ClipboardCheck,
    path: "/api/v1/classbook/absence-excuse-items",
    itemPath: "/api/v1/classbook/absence-excuse-items/{request_id}/{attendance_record_id}",
    permission: "classbook.manage",
    keys: ["request_id", "attendance_record_id"],
    fields: [
      field(
        "attendance_record_id",
        { namespace: "classbook", key: "copy.attendanceRecord" },
        "uuid",
        {
          required: true,
          reference: "attendance_records",
        },
      ),
      field("decision_note", { namespace: "classbook", key: "copy.reasonForDecision" }, "string", {
        nullable: true,
      }),
      field("request_id", { namespace: "classbook", key: "copy.request" }, "uuid", {
        required: true,
        reference: "absence_excuse_requests",
      }),
    ],
    readFields: [
      "attendance_record_id",
      field("decided_at", { namespace: "classbook", key: "copy.decidedOn" }, "date-time", {
        required: true,
        nullable: true,
      }),
      field("decided_by", { namespace: "classbook", key: "copy.decidedBy" }, "uuid", {
        required: true,
        nullable: true,
        reference: "users",
      }),
      field("decision", { namespace: "classbook", key: "copy.decision" }, "string", {
        required: true,
        options: ["pending", "approved", "rejected"],
      }),
      "decision_note",
      "request_id",
    ],
    createSchema: schemas.zAbsenceExcuseItemsCreate,
    patchSchema: schemas.zAbsenceExcuseItemsPatch,
  }),
];
export const workflows: WorkflowDefinition[] = [
  {
    tone: "success",
    ...{
      id: "sign",
      resourceId: "classbook_entries",
      isAvailable: (row) => row.status === "draft",
      get title() {
        return moduleI18n.t("classbook:copy.signRecord");
      },
      path: "/api/v1/classbook/classbook-entries/{entry_id}/sign",
      method: "post",
      permission: "classbook.write",
      get description() {
        return moduleI18n.t("classbook:copy.theSignedRecordWillBeVisibleTo");
      },
      fields: [],
    },
    parse: (value) => value,
  },
  {
    ...{
      id: "attendance",
      resourceId: "classbook_entries",
      get title() {
        return moduleI18n.t("classbook:copy.recordAttendance");
      },
      path: "/api/v1/classbook/classbook-entries/{entry_id}/attendance",
      method: "put",
      permission: "attendance.mark",
      get description() {
        return moduleI18n.t("classbook:copy.attendanceCanOnlyBeRecordedForA");
      },
      fields: [
        field(
          "late_minutes",
          { namespace: "classbook", key: "copy.lateArrivalInMinutes" },
          "integer",
          { nullable: true, min: 0 },
        ),
        field("missed_minutes", { namespace: "classbook", key: "copy.missedMinutes" }, "integer", {
          nullable: true,
          min: 0,
        }),
        field("note", { namespace: "classbook", key: "copy.note" }, "string", { nullable: true }),
        field("status", { namespace: "classbook", key: "copy.status" }, "string", {
          required: true,
          options: ["present", "absent", "late", "released_early"],
        }),
        field("student_id", { namespace: "classbook", key: "copy.student" }, "uuid", {
          required: true,
          reference: "users",
          referenceKey: "person_id",
        }),
      ],
    },
    parse: (value) => schemas.zMarkAttendance.parse(value),
  },
  {
    tone: (values) =>
      values.decision === "rejected"
        ? "danger"
        : values.decision === "approved"
          ? "success"
          : "info",
    ...{
      id: "decide",
      resourceId: "absence_excuse_items",
      isAvailable: (row) => row.decision === "pending",
      get title() {
        return moduleI18n.t("classbook:copy.decideOnAnExcuseRequest");
      },
      path: "/api/v1/classbook/excuse-requests/{request_id}/items/{record_id}/decide",
      method: "post",
      permission: "attendance.excuse",
      get description() {
        return moduleI18n.t("classbook:copy.theDecisionIsSavedInHistoryAnd");
      },
      fields: [
        field("decision", { namespace: "classbook", key: "copy.decision" }, "string", {
          required: true,
          options: ["approved", "rejected"],
          optionTones: { approved: "success", rejected: "danger" },
        }),
        field("note", { namespace: "classbook", key: "copy.note" }, "string", {
          nullable: true,
          maxLength: schemas.zDecision.shape.note.unwrap().unwrap().maxLength ?? undefined,
        }),
      ],
    },
    parse: (value) => schemas.zDecision.parse(value),
  },
];
