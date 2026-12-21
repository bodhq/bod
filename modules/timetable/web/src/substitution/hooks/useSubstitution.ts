import type { ScheduleLesson } from "@bod/api-client/types.gen";

import {
  addDays,
  isSchoolDate,
  today,
  useAuthUser,
  usePermissions,
  useQueryValue,
  useTranslation,
  useWorkspaceRefresh,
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
import { requestApi } from "../requests/api";

export function useSubstitution() {
  const { t } = useTranslation("timetable");
  const user = useAuthUser(),
    can = usePermissions(),
    command = usePlanningCommand(),
    refresh = useWorkspaceRefresh();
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
  const period = { from, to };
  const validPeriod =
    isSchoolDate(from) && isSchoolDate(to) && from <= to && to <= addDays(from, 92);
  const scopeKey = `${from}:${to}`;
  const [selection, setSelection] = useState({ scope: scopeKey, ids: [] as string[] }),
    [offset, setOffset] = useState(0);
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
  const proposals = useQuery({
    queryKey: [...workspaceKey, "substitution-proposals", offset],
    queryFn: ({ signal }) => requestApi.proposals({ query: { offset, limit: 20 }, signal }),
    enabled: section === "requests" && can("timetable.substitute"),
  });
  const [draft, setDraft] = useState<SubstitutionDraft | null>(null);
  const [editing, setEditing] = useState<LessonSelection | null>(null);
  const reviseDraft = async () => {
    if (!draft) return;
    const { data } = await schedule.refetch({ throwOnError: true });
    const current = new Map(data?.map((row) => [row.lesson_occurrence_id, row]));
    const lessons = draft.changes.map((change) => {
      const lesson = current.get(change.lesson_occurrence_id);
      if (!lesson || lesson.change_type === "cancelled") throw new Error(t("substitute.missing"));
      return lesson;
    });
    // znovu pouzijeme jen rucni volby, predchozi suplovani nacteme z aktualnich dat
    setEditing({
      lessons,
      initial: draft.values,
      original: draft.original,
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
    const ids = await Promise.all(
      lessons.map(
        async (lesson) =>
          lesson.lesson_occurrence_id ??
          materialized[substitutionLessonKey(lesson)] ??
          (await materializeLesson(lesson.timetable_entry_id, lesson.scheduled_date)).id,
      ),
    );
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
        body: { lesson_occurrence_id: id ?? "", replace, limit: 10, max_evaluations: 100 },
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
    onSuccess: async () => {
      await refresh();
      await proposals.refetch();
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
      setFrom(value.from, { changesTo: value.to, focusLesson: "" });
      setSelection({ scope: `${value.from}:${value.to}`, ids: [] });
      recommendations.reset();
    },
    selected,
    setSelected: (value: SetStateAction<string[]>) => {
      setSelection({ scope: scopeKey, ids: typeof value === "function" ? value(selected) : value });
      recommendations.reset();
    },
    offset,
    setOffset,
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
