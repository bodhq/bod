import type { Row } from "@bod/core";
import type { GroupContext } from "../membership";

import { zGroupDivisionsRead, zTeachingGroupsRead } from "@bod/api-client/zod.gen";
import {
  i18n as moduleI18n,
  recordQueries,
  request,
  rowLabel,
  useCommandSession,
  useTranslation as useModuleTranslation,
  useRecordCatalog,
  useRecordScope,
  useWorkspaceRefresh,
} from "@bod/core";
import { useMutation, useQueries } from "@tanstack/react-query";
import { useState } from "react";

import { alphabeticalGroupCounts } from "../group-roster";

export function useAutomaticGroupBuilder({
  open,
  initialClassId = "",
  classes,
  context,
  onCreated,
}: {
  open: boolean;
  initialClassId?: string;
  classes: Row[];
  context: GroupContext;
  onCreated: (id: string) => void;
}) {
  const { t } = useModuleTranslation("school");
  const { getResource, getWorkflow } = useRecordCatalog();
  const refresh = useWorkspaceRefresh();
  const checkSession = useCommandSession();
  const scope = useRecordScope();
  const [source, setSource] = useState("");
  const [classId, setClassId] = useState(initialClassId);
  const [method, setMethod] = useState("alphabetical");
  const [divisionName, setDivisionName] = useState("");
  const [count, setCount] = useState(2);
  const [names, setNames] = useState<Record<number, string>>({});
  const [mapping, setMapping] = useState<Record<string, number>>({});
  const [day, setDay] = useState(scope?.interval.start ?? "");
  const [review, setReview] = useState(false);
  const [confirmRecompute, setConfirmRecompute] = useState(false);
  const [prepared, setPrepared] = useState<Row | null>(null);
  const [createdGroups, setCreatedGroups] = useState<Row[]>([]);
  const [savedRules, setSavedRules] = useState<string[]>([]);
  const queries = useQueries({
    queries: ["group_divisions", "group_specialization_rules", "group_study_field_rules"].map(
      (id) => ({
        ...recordQueries.all(getResource(id)),
        enabled: open,
      }),
    ),
  });
  const divisions = queries[0]?.data ?? [];
  const existing = divisions.find((row) => row.id === source);
  const classroom = classes.find((row) => row.id === (existing?.class_id ?? classId));
  const selectedMethod = String(existing?.method ?? method);
  const ruleField = selectedMethod === "study_field" ? "study_field_id" : "specialization_id";
  const rules = queries[selectedMethod === "study_field" ? 2 : 1]?.data ?? [];
  const effectiveGroups = existing
    ? context.groups
        .filter((row) => row.division_id === existing.id)
        .sort((a, b) => Number(a.position) - Number(b.position))
    : createdGroups;
  const groupCount = existing ? effectiveGroups.length : count;
  const title = existing
    ? rowLabel(existing)
    : divisionName.trim() ||
      moduleI18n.t("school:copy.division", {
        value0: classroom ? rowLabel(classroom) : moduleI18n.t("school:copy.class"),
      });
  const groupKey = (position: number) =>
    String(effectiveGroups[position]?.id ?? `target-position-${position + 1}`);
  const defaultName = (index: number) =>
    t("automatic.defaultName", {
      name: classroom ? rowLabel(classroom) : t("copy.class"),
      number: index + 1,
    });
  const groupName = (index: number) =>
    existing ? rowLabel(effectiveGroups[index] ?? {}) : names[index]?.trim() || defaultName(index);
  const enrollments = context.enrollments.filter(
    (row) =>
      row.class_id === classroom?.id &&
      String(row.valid_from) <= day &&
      day < String(row.valid_to ?? "9999-12-31"),
  );
  const specializationIds = [...new Set(enrollments.map((row) => String(row[ruleField] ?? "")))];
  const groupIndex = (specializationId: string) =>
    existing
      ? effectiveGroups.findIndex((group) =>
          rules.some((rule) => rule.group_id === group.id && rule[ruleField] === specializationId),
        )
      : (mapping[specializationId] ??
        Math.max(0, specializationIds.indexOf(specializationId)) % Math.max(1, groupCount));
  const counts =
    selectedMethod === "alphabetical"
      ? alphabeticalGroupCounts(enrollments.length, groupCount)
      : Array.from(
          { length: groupCount },
          (_, index) =>
            enrollments.filter((row) => groupIndex(String(row[ruleField] ?? "")) === index).length,
        );
  const groupIds = effectiveGroups.map((row) => row.id);
  const affected = context.memberships.filter(
    (row) => groupIds.includes(row.group_id) && (!row.valid_to || String(row.valid_to) > day),
  );
  const uncovered =
    ["specialization", "study_field"].includes(selectedMethod) &&
    specializationIds.some((id) => !id || groupIndex(id) < 0 || groupIndex(id) >= groupCount);
  const earliest = String(existing?.effective_from ?? scope?.interval.start ?? "");
  const uniqueNames =
    new Set(Array.from({ length: groupCount }, (_, index) => groupName(index))).size === groupCount;
  const valid =
    !!scope &&
    !!classroom &&
    day >= earliest &&
    day < scope.interval.end &&
    enrollments.length > 0 &&
    groupCount >= 2 &&
    groupCount <= 10 &&
    groupCount <= enrollments.length &&
    !uncovered &&
    (!affected.length || confirmRecompute) &&
    uniqueNames;
  const generate = useMutation({
    mutationFn: async () => {
      checkSession();
      if (!valid || !scope || !classroom)
        throw new Error(moduleI18n.t("school:copy.checkTheClassDateTargetGroupsAnd"));
      let division = existing ?? prepared;
      if (!division) {
        const resource = getResource("group_divisions");
        division = await request<Row>("POST", resource.path, {
          body: resource.parseCreate({
            class_id: classroom.id,
            name: title,
            method: selectedMethod,
            effective_from: day,
          }),
        });
        checkSession();
      }
      const targets = [...effectiveGroups];
      const matchesTarget = (group: Row, index: number) =>
        zTeachingGroupsRead.shape.id.safeParse(group.id).success &&
        group.school_year_id === scope.defaults.school_year_id &&
        group.division_id === division.id &&
        group.membership_mode === "explicit" &&
        group.position === index + 1 &&
        group.name === groupName(index);
      try {
        if (!existing) {
          if (
            !zGroupDivisionsRead.shape.id.safeParse(division.id).success ||
            division.class_id !== classroom.id ||
            division.method !== selectedMethod ||
            division.effective_from !== day ||
            division.name !== title ||
            !targets.every(matchesTarget)
          )
            throw new Error(t("members.blocked"));
          setPrepared(division);
          for (let index = targets.length; index < groupCount; index++) {
            const resource = getResource("teaching_groups");
            const group = await request<Row>("POST", resource.path, {
              body: resource.parseCreate({
                school_year_id: scope.defaults.school_year_id,
                name: groupName(index),
                membership_mode: "explicit",
                division_id: division.id,
                position: index + 1,
              }),
            });
            checkSession();
            if (!matchesTarget(group, index) || targets.some((row) => row.id === group.id))
              throw new Error(t("members.blocked"));
            targets.push(group);
            setCreatedGroups([...targets]);
          }
          if (["specialization", "study_field"].includes(selectedMethod))
            for (const id of specializationIds.filter((id) => id && !savedRules.includes(id))) {
              const resource = getResource(
                selectedMethod === "study_field"
                  ? "group_study_field_rules"
                  : "group_specialization_rules",
              );
              const target = targets[groupIndex(id)];
              if (!target)
                throw new Error(moduleI18n.t("school:copy.aSpecialisationHasNoTargetGroup"));
              await request("POST", resource.path, {
                body: resource.parseCreate({ group_id: target.id, [ruleField]: id }),
              });
              checkSession();
              setSavedRules((previous) => [...previous, id]);
            }
        }
        const workflow = getWorkflow("divide");
        await request(
          "POST",
          workflow.path.replace("{division_id}", encodeURIComponent(String(division.id))),
          { body: workflow.parse({ effective_from: day, confirm_recompute: confirmRecompute }) },
        );
        checkSession();
      } finally {
        await refresh();
      }
      checkSession();
      reset();
      onCreated(String(targets[0]?.id ?? ""));
    },
  });
  const reset = () => {
    setSource("");
    setClassId(initialClassId);
    setMethod("alphabetical");
    setDivisionName("");
    setCount(2);
    setNames({});
    setMapping({});
    setDay(scope?.interval.start ?? "");
    setReview(false);
    setConfirmRecompute(false);
    setPrepared(null);
    setCreatedGroups([]);
    setSavedRules([]);
    generate.reset();
  };
  const locked = !!prepared || generate.isPending;
  return {
    dirty:
      !!source ||
      classId !== initialClassId ||
      method !== "alphabetical" ||
      !!divisionName ||
      count !== 2 ||
      !!Object.keys(names).length ||
      !!Object.keys(mapping).length ||
      day !== (scope?.interval.start ?? "") ||
      confirmRecompute,
    scope,
    source,
    setSource,
    setClassId,
    method,
    setMethod,
    divisionName,
    setDivisionName,
    count,
    setCount,
    names,
    defaultName,
    uniqueNames,
    setNames,
    setMapping,
    day,
    setDay,
    review,
    setReview,
    confirmRecompute,
    setConfirmRecompute,
    prepared,
    createdGroups,
    queries,
    divisions: divisions.filter(
      (row) => row.method !== "manual" && classes.some((item) => item.id === row.class_id),
    ),
    existing,
    classroom,
    selectedMethod,
    groupCount,
    title,
    groupKey,
    groupName,
    enrollments,
    specializationIds,
    groupIndex,
    counts,
    affected,
    uncovered,
    earliest,
    valid,
    generate,
    reset,
    locked,
  };
}
