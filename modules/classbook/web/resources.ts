import type { ResourceDefinition, WorkflowDefinition } from "@bod/core";

import * as schemas from "@bod/api-client/zod.gen";
import { dateLabel, defineResource, field } from "@bod/core";
import { ClipboardCheck, MessageSquare, NotebookPen, UserCheck, Users } from "lucide-react";

import { attendanceRecordValue } from "./attendance";
import { excuseRequestValue } from "./excuse-status";

export const resources: ResourceDefinition[] = [
  defineResource({
    id: "classbook_entries",
    labelReferences: ["subjects", "teaching_groups"],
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
    title: "Zápisy třídnice",
    createLabel: "Zapsat výuku",
    icon: NotebookPen,
    path: "/api/v1/classbook/classbook-entries",
    itemPath: "/api/v1/classbook/classbook-entries/{id}",
    permission: "classbook.manage",
    keys: ["id"],
    fields: [
      field("correction_reason", "Důvod opravy podepsaného zápisu", "string", {
        nullable: true,
        patchOnly: true,
        maxLength: 10000,
      }),
      field("actual_room_id", "Skutečná učebna", "uuid", { nullable: true, reference: "rooms" }),
      field("actual_teacher_id", "Vyučující", "uuid", { required: true, reference: "users" }),
      field("ends_at", "Končí", "date-time", { required: true }),
      field("group_id", "Skupina", "uuid", { required: true, reference: "teaching_groups" }),
      field("lesson_occurrence_id", "Konkrétní hodina", "uuid", {
        nullable: true,
        reference: "lesson_occurrences",
      }),
      field("note", "Poznámka", "string", { nullable: true }),
      field("starts_at", "Začíná", "date-time", { required: true }),
      field("status", "Stav", "string", { defaultValue: "draft", options: ["draft", "signed"] }),
      field("subject_id", "Předmět", "uuid", { required: true, reference: "subjects" }),
      field("topic", "Téma výuky", "string", { nullable: true }),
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
      field("signed_at", "Podepsáno", "date-time", { required: true, nullable: true }),
      field("signed_by", "Podepsal", "uuid", { required: true, nullable: true }),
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
    title: "Žáci v hodinách",
    createLabel: "Přidat žáka do hodiny",
    icon: Users,
    path: "/api/v1/classbook/classbook-participants",
    itemPath: "/api/v1/classbook/classbook-participants/{classbook_entry_id}/{student_id}",
    permission: "classbook.manage",
    keys: ["classbook_entry_id", "student_id"],
    fields: [
      field("classbook_entry_id", "Zápis třídnice", "uuid", {
        required: true,
        reference: "classbook_entries",
      }),
      field("student_id", "Žák", "uuid", { required: true, reference: "users" }),
    ],
    readFields: ["classbook_entry_id", "student_id"],
    createSchema: schemas.zClassbookParticipantsCreate,
  }),
  defineResource({
    id: "attendance_records",
    listFields: ["student_id", "classbook_entry_id", "status"],
    getValue: attendanceRecordValue,
    module: "classbook",
    title: "Docházka",
    createLabel: "Zapsat docházku",
    description: "Zkontrolujte přítomnost, zpoždění a absence žáků.",
    icon: UserCheck,
    path: "/api/v1/classbook/attendance-records",
    itemPath: "/api/v1/classbook/attendance-records/{id}",
    permission: "classbook.manage",
    keys: ["id"],
    fields: [
      field("classbook_entry_id", "Výuka", "uuid", {
        required: true,
        reference: "classbook_entries",
      }),
      field("late_minutes", "Zpoždění v minutách", "integer", { nullable: true }),
      field("missed_minutes", "Zameškané minuty", "integer", { nullable: true }),
      field("note", "Poznámka", "string", { nullable: true }),
      field("status", "Účast a absence", "string", {
        required: true,
        options: ["present", "absent", "late", "released_early"],
      }),
      field("student_id", "Žák", "uuid", { required: true, reference: "users" }),
    ],
    readFields: [
      "classbook_entry_id",
      field("excuse_reason", { namespace: "classbook", key: "review.reason" }, "string", {
        required: true,
        nullable: true,
      }),
      field("excused_at", "Omluveno dne", "date-time", { required: true, nullable: true }),
      field("excused_by", "Omluvil", "uuid", {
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
      field("recorded_at", "Zapsáno", "date-time", { required: true }),
      field("recorded_by", "Zapsal", "uuid", { required: true, reference: "users" }),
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
    createLabel: "Nová omluvenka",
    description: "Přehled omluvenek a rozhodnutí o jednotlivých hodinách.",
    icon: MessageSquare,
    title: "Žádosti o omluvení",
    path: "/api/v1/classbook/absence-excuse-requests",
    itemPath: "/api/v1/classbook/absence-excuse-requests/{id}",
    permission: "classbook.manage",
    keys: ["id"],
    fields: [
      field("reason", "Důvod", "string", { required: true }),
      field("requested_by", "Žadatel", "uuid", { required: true, reference: "users" }),
      field("status", "Stav", "string", {
        defaultValue: "open",
        options: ["open", "closed", "withdrawn"],
      }),
      field("student_id", "Žák", "uuid", { required: true, reference: "users" }),
    ],
    readFields: [
      field("closed_at", "Uzavřeno", "date-time", { required: true, nullable: true }),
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
    title: "Položky omluvenek",
    createLabel: "Přidat absenci do omluvenky",
    icon: ClipboardCheck,
    path: "/api/v1/classbook/absence-excuse-items",
    itemPath: "/api/v1/classbook/absence-excuse-items/{request_id}/{attendance_record_id}",
    permission: "classbook.manage",
    keys: ["request_id", "attendance_record_id"],
    fields: [
      field("attendance_record_id", "Záznam docházky", "uuid", {
        required: true,
        reference: "attendance_records",
      }),
      field("decision_note", "Odůvodnění rozhodnutí", "string", { nullable: true }),
      field("request_id", "Žádost", "uuid", {
        required: true,
        reference: "absence_excuse_requests",
      }),
    ],
    readFields: [
      "attendance_record_id",
      field("decided_at", "Rozhodnuto", "date-time", { required: true, nullable: true }),
      field("decided_by", "Rozhodl", "uuid", {
        required: true,
        nullable: true,
        reference: "users",
      }),
      field("decision", "Rozhodnutí", "string", {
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
      title: "Podepsat zápis",
      path: "/api/v1/classbook/classbook-entries/{entry_id}/sign",
      method: "post",
      permission: "classbook.write",
      description:
        "Podepsaný zápis bude dostupný žákům a rodičům. Další opravy vyžadují zvláštní oprávnění.",
      fields: [],
    },
    parse: (value) => value,
  },
  {
    ...{
      id: "attendance",
      resourceId: "classbook_entries",
      title: "Zapsat docházku",
      path: "/api/v1/classbook/classbook-entries/{entry_id}/attendance",
      method: "put",
      permission: "attendance.mark",
      description: "Docházku lze zapsat pouze žákovi ze seznamu této hodiny.",
      fields: [
        field("late_minutes", "Zpoždění v minutách", "integer", { nullable: true, min: 0 }),
        field("missed_minutes", "Zameškané minuty", "integer", { nullable: true, min: 0 }),
        field("note", "Poznámka", "string", { nullable: true }),
        field("status", "Stav", "string", {
          required: true,
          options: ["present", "absent", "late", "released_early"],
        }),
        field("student_id", "Žák", "uuid", { required: true, reference: "users" }),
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
      title: "Rozhodnout o omluvence",
      path: "/api/v1/classbook/excuse-requests/{request_id}/items/{record_id}/decide",
      method: "post",
      permission: "attendance.excuse",
      description: "Rozhodnutí se uloží do historie a při schválení změní docházku.",
      fields: [
        field("decision", "Rozhodnutí", "string", {
          required: true,
          options: ["approved", "rejected"],
          optionTones: { approved: "success", rejected: "danger" },
        }),
        field("note", "Poznámka", "string", { nullable: true, maxLength: 10000 }),
      ],
    },
    parse: (value) => schemas.zDecision.parse(value),
  },
];
