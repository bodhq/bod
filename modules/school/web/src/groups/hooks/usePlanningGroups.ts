import type { Row } from "@bod/core";

import {
  isSchoolDate,
  recordQueries,
  request,
  rowLabel,
  usePermissions,
  useRecordCatalog,
  useRecordData,
  useRecordScope,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { type GroupContext, groupMembers } from "../membership";

export function usePlanningGroups() {
  const { t } = useTranslation("school");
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
  const { getResource } = useRecordCatalog();
  const refresh = useWorkspaceRefresh();
  const [selectedId, setSelectedId] = useState("");
  const [adding, setAdding] = useState(false);
  const [creationMethod, setCreationMethod] = useState("choose");
  const [review, setReview] = useState(false);
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [created, setCreated] = useState<Row | null>(null);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sourceGroup, setSourceGroup] = useState("");
  const accounts = useQuery({
    ...recordQueries.directory(),
    enabled: can("users.manage"),
  });
  const groups = data
    .rows("teaching_groups")
    .filter((row) => !scope || row.school_year_id === scope.defaults.school_year_id);
  const classes = data
    .rows("classes")
    .filter((row) => !scope || row.school_year_id === scope.defaults.school_year_id);
  const selected = groups.find((row) => row.id === selectedId) ?? groups[0];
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
  const students = (accounts.data ?? []).filter(
    (row) => row.is_active && row.roles?.includes("student"),
  );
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
  const save = useMutation({
    mutationFn: async () => {
      if (!scope || !name.trim() || !chosen.length || !validPeriod)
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
        setCreated(group);
      }
      try {
        for (const id of chosen.filter((id) => !savedIds.includes(id))) {
          const resource = getResource("teaching_group_memberships");
          await request("POST", resource.path, {
            body: resource.parseCreate({
              group_id: group.id,
              student_id: id,
              valid_from: from,
              valid_to: membershipTo,
            }),
          });
          setSavedIds((previous) => [...previous, id]);
        }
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
    setSavedIds([]);
    setChosen([]);
    setName("");
    setSourceGroup("");
    setFrom(scope?.interval.start ?? "");
    setTo(scope?.interval.end ?? "");
    save.reset();
  };
  const createClassGroup = useMutation({
    mutationFn: async (body: Row) => {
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
      await refresh();
      setSelectedId(String(created.id));
      setAdding(false);
    },
  });
  return {
    data,
    scope,
    can,
    setSelectedId,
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
    savedIds,
    from,
    setFrom,
    to,
    setTo,
    sourceGroup,
    setSourceGroup,
    accounts,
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
