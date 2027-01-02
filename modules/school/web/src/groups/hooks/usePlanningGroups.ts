import type { Row } from "@bod/core";

import { zTeachingGroupsRead } from "@bod/api-client/zod.gen";
import {
  isSchoolDate,
  request,
  rowLabel,
  useCommandSession,
  usePermissions,
  useQueryValue,
  useRecordCatalog,
  useRecordData,
  useRecordScope,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { membershipLimit, membershipPreview, useMembershipChange } from "../api";
import { type GroupContext, groupCategory, groupClassNames, groupMembers } from "../membership";
import { useGroupStudents } from "./useGroupStudents";

export function usePlanningGroups() {
  const { t, i18n } = useTranslation("school");
  const data = useRecordData([
    "teaching_groups",
    "teaching_group_memberships",
    "class_enrollments",
    "classes",
    "specializations",
    "study_fields",
  ]);
  const scope = useRecordScope();
  const can = usePermissions();
  const checkSession = useCommandSession();
  const { getResource } = useRecordCatalog();
  const refresh = useWorkspaceRefresh();
  const [classId] = useQueryValue("groupClass");
  const [selectedId, select] = useQueryValue("planningGroup");
  const setSelectedId = (id: string) => select(id, { groupClass: "" });
  const [adding, setAdding] = useState(false);
  const [creationMethod, setCreationMethod] = useState("choose");
  const [review, setReview] = useState(false);
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [created, setCreated] = useState<Row | null>(null);
  const applyMembers = useMembershipChange();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sourceGroup, setSourceGroup] = useState("");
  const groups = data
    .rows("teaching_groups")
    .filter((row) => !scope || row.school_year_id === scope.defaults.school_year_id)
    .sort((a, b) =>
      rowLabel(a).localeCompare(rowLabel(b), i18n.resolvedLanguage, { numeric: true }),
    );
  const classes = data
    .rows("classes")
    .filter((row) => !scope || row.school_year_id === scope.defaults.school_year_id);
  const sourceClass = classes.find((row) => row.id === classId);
  const selected = classId
    ? sourceClass &&
      groups.find(
        (row) =>
          row.source_class_id === sourceClass.id && row.membership_mode === "class_enrollment",
      )
    : selectedId
      ? groups.find((row) => row.id === selectedId)
      : groups[0];
  const context: GroupContext = {
    groups: data.rows("teaching_groups"),
    memberships: data.rows("teaching_group_memberships"),
    enrollments: data.rows("class_enrollments"),
    from: scope?.interval.start ?? "0000-01-01",
    to: scope?.interval.end ?? "9999-12-31",
    membershipAvailable: [
      "teaching_groups",
      "teaching_group_memberships",
      "class_enrollments",
    ].every(data.available),
  };
  const classesFor = groupClassNames({ ...context, groups }, classes);
  const directory = groups.map((group) => {
    const name = rowLabel(group);
    const classNames = classesFor(group.id);
    return {
      id: String(group.id),
      category: groupCategory(group),
      wholeClass: group.membership_mode === "class_enrollment",
      name,
      source:
        group.membership_mode === "class_enrollment"
          ? t("groups.classGroup")
          : classNames || t("groups.customGroup"),
      label:
        classNames && name !== classNames
          ? t("groups.composition", { name, classes: classNames })
          : name,
      count: context.membershipAvailable
        ? new Set(groupMembers(group.id, context).map((row) => row.student_id)).size
        : undefined,
    };
  });
  const memberIds = selected
    ? [...new Set(groupMembers(selected.id, context).map((row) => String(row.student_id)))]
    : [];
  const membershipTo = to || scope?.interval.end || "";
  const validPeriod =
    !!scope &&
    isSchoolDate(from) &&
    isSchoolDate(membershipTo) &&
    from >= scope.interval.start &&
    membershipTo <= scope.interval.end &&
    from < membershipTo;
  const membershipContext = { ...context, from, to: membershipTo };
  const students = useGroupStudents(
    String(scope?.defaults.school_year_id ?? ""),
    validPeriod ? from : (scope?.interval.start ?? ""),
    context.enrollments,
    context.memberships,
  );
  const selectionValid =
    students.ready &&
    chosen.length > 0 &&
    chosen.length <= membershipLimit &&
    new Set(chosen).size === chosen.length &&
    chosen.every((id) => students.roster.get(id)?.active);
  const save = useMutation({
    mutationFn: async () => {
      checkSession();
      if (!scope || !name.trim() || !selectionValid || !validPeriod)
        throw new Error(t("manual.invalid"));
      let group = created;
      if (!group) {
        const resource = getResource("teaching_groups");
        group = await request<Row>("POST", resource.path, {
          body: resource.parseCreate({
            name: name.trim(),
            membership_mode: "explicit",
            school_year_id: scope.defaults.school_year_id,
          }),
        });
      }
      checkSession();
      if (
        !zTeachingGroupsRead.shape.id.safeParse(group.id).success ||
        group.school_year_id !== scope.defaults.school_year_id ||
        group.membership_mode !== "explicit" ||
        group.name !== name.trim()
      )
        throw new Error(t("members.blocked"));
      setCreated(group);
      try {
        const id = String(group.id);
        const selection = {
          student_ids: chosen,
          operation: "add" as const,
          on_date: from,
          valid_to: membershipTo,
        };
        const plan = await membershipPreview(id, selection);
        checkSession();
        const members = new Set([...plan.added, ...plan.retained]);
        if (
          !plan.confirmation_available ||
          !plan.preview_revision.trim() ||
          plan.blockers.length ||
          plan.removed.length ||
          plan.affected_lesson_ids?.length ||
          plan.overlap_student_ids?.length ||
          members.size !== plan.added.length + plan.retained.length ||
          members.size !== chosen.length ||
          chosen.some((student) => !members.has(student))
        )
          throw new Error(t("members.blocked"));
        if (plan.added.length) await applyMembers(id, selection, plan.preview_revision);
        checkSession();
        setSelectedId(String(group.id));
        setAdding(false);
      } finally {
        await refresh();
      }
    },
  });
  const open = () => {
    setAdding(true);
    setCreationMethod("choose");
    setReview(false);
    setCreated(null);
    setChosen([]);
    setName("");
    setSourceGroup("");
    setFrom(scope?.interval.start ?? "");
    setTo(scope?.interval.end ?? "");
    save.reset();
  };
  const createClassGroup = useMutation({
    mutationFn: async (body: Row) => {
      checkSession();
      const classroom = classes.find((row) => row.id === body.source_class_id);
      if (!classroom) throw new Error(t("groups.selectClass"));
      const resource = getResource("teaching_groups");
      const created = await request<Row>("POST", resource.path, {
        body: resource.parseCreate({
          name: rowLabel(classroom),
          school_year_id: classroom.school_year_id,
          source_class_id: classroom.id,
          membership_mode: "class_enrollment",
        }),
      });
      checkSession();
      if (
        !zTeachingGroupsRead.shape.id.safeParse(created.id).success ||
        created.membership_mode !== "class_enrollment" ||
        created.source_class_id !== classroom.id ||
        created.school_year_id !== classroom.school_year_id
      )
        throw new Error(t("members.blocked"));
      await refresh();
      checkSession();
      setSelectedId(String(created.id));
      setAdding(false);
    },
  });
  return {
    data,
    scope,
    can,
    setSelectedId,
    detailOpen: !!classId || !!selectedId,
    missingGroup: !classId && !!selectedId && !selected,
    directory,
    sourceClass,
    missingClass: !!classId && !sourceClass,
    adding,
    setAdding,
    creationMethod,
    setCreationMethod,
    review,
    setReview,
    name,
    setName,
    chosen,
    setChosen,
    created,
    from,
    setFrom,
    to,
    setTo,
    sourceGroup,
    setSourceGroup,
    selectionValid,
    groups,
    classes,
    selected,
    context,
    membershipContext,
    validPeriod,
    students,
    memberIds,
    save,
    open,
    createClassGroup,
  };
}
