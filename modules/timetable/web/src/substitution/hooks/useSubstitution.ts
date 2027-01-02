import type { ScheduleLesson } from "@bod/api-client/types.gen";

import {
  addDays,
  isSchoolDate,
  today,
  useAuthUser,
  useCommandSession,
  usePagedRows,
  usePermissions,
  useQueryValue,
  useTranslation,
  workspaceKey,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { useMutation, useQuery } from "@tanstack/react-query";
import { type SetStateAction, useState } from "react";

import { materializeLesson } from "../../schedule/api";
import { scheduleQueries } from "../../schedule/queries";
import { usePlanningCommand } from "../../workspace/hooks/usePlanningCommand";
import { dailySection } from "../../workspace/navigation";
import { substitutionApi } from "../api";
import {
  type LessonSelection,
  type SubstitutionDraft,
  substitutionLessonKey,
} from "../lessons/model";
import { requestApi, requestLimits } from "../requests/api";

export function useSubstitutionRoute() {
  const user = useAuthUser();
  const can = usePermissions();
  const [requestedSection] = useQueryValue("changesTab");
  const ownRequests = schoolRole(user) === "teacher" && can("timetable.read");
  const [legacyResource] = useQueryValue("evidence");
  const section = dailySection(
    legacyResource === "teacher_unavailability" ? "absences" : requestedSection,
    can,
    ownRequests,
  );
  const [start, setFrom] = useQueryValue("changesFrom");
  const from = start || today();
  const upcoming = !start && section === "requests" && ownRequests && !can("timetable.substitute");
  const [to] = useQueryValue("changesTo", upcoming ? addDays(from, 6) : from);
  return { user, can, ownRequests, section, period: { from, to }, setFrom };
}

export function useSubstitution(route: ReturnType<typeof useSubstitutionRoute>) {
  const { t } = useTranslation("timetable");
  const command = usePlanningCommand();
  const checkSession = useCommandSession();
  const { user, can, ownRequests, section, period, setFrom } = route;
  const { from, to } = period;
  const validPeriod =
    isSchoolDate(from) && isSchoolDate(to) && from <= to && to <= addDays(from, 92);
  const scopeKey = `${from}:${to}`;
  const [selection, setSelection] = useState({ scope: scopeKey, ids: [] as string[] });
  const selected = selection.scope === scopeKey ? selection.ids : [];
  const schedule = useQuery({
    ...scheduleQueries.week(
      period.from,
      isSchoolDate(period.to) ? addDays(period.to, 1) : period.from,
      "",
      true,
    ),
    enabled:
      section === "lessons" && can("timetable.substitute") && can("timetable.read") && validPeriod,
  });
  const proposals = usePagedRows(
    (offset) => ({
      queryKey: [...workspaceKey, "substitution-proposals", offset],
      queryFn: ({ signal }) =>
        requestApi.proposals({ query: { offset, limit: requestLimits.page }, signal }),
      enabled: section === "requests" && can("timetable.substitute"),
    }),
    requestLimits.page,
  );
  const [draft, setDraft] = useState<SubstitutionDraft | null>(null);
  const [editing, setEditing] = useState<LessonSelection | null>(null);
  const reviseDraft = async (additional: ScheduleLesson[] = []) => {
    if (!draft) return;
    const { data } = await schedule.refetch({ throwOnError: true });
    checkSession();
    const current = new Map<string, ScheduleLesson>();
    const available = new Map<string, ScheduleLesson>();
    for (const row of data ?? []) {
      const id = row.lesson_occurrence_id;
      const key = substitutionLessonKey(row);
      if ((id && current.has(id)) || available.has(key)) throw new Error(t("commands.changed"));
      if (id) current.set(id, row);
      available.set(key, row);
    }
    const originals = new Map(draft.original.map((row) => [row.lesson_occurrence_id, row]));
    const lessons = draft.changes.map((change) => {
      const lesson = current.get(change.lesson_occurrence_id);
      if (!lesson || lesson.change_type === "cancelled") throw new Error(t("substitute.missing"));
      const before = originals.get(change.lesson_occurrence_id);
      if (
        !before ||
        substitutionLessonKey(before) !== substitutionLessonKey(lesson) ||
        before.timetable_version_id !== lesson.timetable_version_id
      )
        throw new Error(t("commands.changed"));
      return lesson;
    });
    const added = additional.map((before) => {
      const lesson = available.get(substitutionLessonKey(before));
      if (
        !lesson ||
        lesson.change_type ||
        lesson.timetable_version_id !== before.timetable_version_id ||
        lesson.starts_at !== before.starts_at ||
        lesson.ends_at !== before.ends_at ||
        lesson.teacher_id !== before.teacher_id ||
        lesson.room_id !== before.room_id ||
        lesson.group_id !== before.group_id ||
        lesson.subject_id !== before.subject_id
      )
        throw new Error(t("commands.changed"));
      return lesson;
    });
    // znovu pouzijeme jen rucni volby, predchozi suplovani nacteme z aktualnich dat
    setEditing({
      lessons: [...lessons, ...added],
      initial: draft.values,
      original: [...draft.original, ...additional],
      originalNotes: draft.originalNotes,
    });
    setDraft(null);
  };
  const [materialized, setMaterialized] = useState<Record<string, string>>({});
  const hydrated = (schedule.data ?? []).map((lesson) => ({
    ...lesson,
    lesson_occurrence_id:
      lesson.lesson_occurrence_id ?? materialized[substitutionLessonKey(lesson)] ?? null,
  }));
  const materialize = async (lessons: ScheduleLesson[]) => {
    checkSession();
    const ids = await Promise.all(
      lessons.map(
        async (lesson) =>
          lesson.lesson_occurrence_id ??
          materialized[substitutionLessonKey(lesson)] ??
          (await materializeLesson(lesson.timetable_entry_id, lesson.scheduled_date)).id,
      ),
    );
    checkSession();
    if (new Set(ids).size !== lessons.length) throw new Error(t("commands.changed"));
    setMaterialized((previous) => ({
      ...previous,
      ...Object.fromEntries(
        lessons.map((lesson, i) => [substitutionLessonKey(lesson), ids[i] ?? ""]),
      ),
    }));
    return ids;
  };
  const recommendations = useMutation({
    mutationFn: async ({
      replace,
      lesson,
    }: {
      replace: "teacher" | "room";
      lesson: ScheduleLesson;
      scope: string;
    }) => {
      const [id] = await materialize([lesson]);
      return substitutionApi.substitutes({
        body: { lesson_occurrence_id: id ?? "", replace },
      });
    },
  });
  const recommend = (lesson: ScheduleLesson, replace: "teacher" | "room") => {
    if (lesson.change_type === "cancelled") return;
    recommendations.mutate({ replace, lesson, scope: scopeKey });
  };
  const decide = useMutation({
    mutationFn: async ({
      id,
      decision,
      note,
      revision,
    }: {
      id: string;
      decision: "apply" | "reject" | "withdraw";
      note: string;
      revision: string;
    }) => {
      return command(
        `proposal:${id}:${decision}`,
        revision,
        { decision, note: note || null },
        (body) => requestApi.decide({ path: { request_id: id }, body }),
      );
    },
  });
  return {
    ownRequests,
    scopeKey,
    user,
    can,
    hydrated,
    period,
    section,
    validPeriod,
    setPeriod: (value: { from: string; to: string }) => {
      setFrom(value.from, { changesTo: value.to, focusLesson: "", teacherAbsence: "" });
      setSelection({ scope: `${value.from}:${value.to}`, ids: [] });
      recommendations.reset();
    },
    selected,
    setSelected: (value: SetStateAction<string[]>) => {
      setSelection({ scope: scopeKey, ids: typeof value === "function" ? value(selected) : value });
      recommendations.reset();
    },

    schedule,
    proposals,
    editing,
    setEditing,
    draft,
    setDraft,
    reviseDraft,
    materialize,
    recommendations,
    recommend,
    decide,
  };
}
