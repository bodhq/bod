import type { VersionOverview } from "@bod/api-client";

import {
  addDays,
  personIdFor,
  request,
  rowLabel,
  schoolInstant,
  today,
  useAuthUser,
  useRecordOptions,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { schoolRole } from "@bod/school";
import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { usePlanningCommand } from "../../../workspace/hooks/usePlanningCommand";
import { useTeachingChoices } from "../../../workspace/hooks/useTeachingChoices";
import { useTeachingResources } from "../../hooks/useTeachingResources";
import { requestApi } from "../../requests/api";
import { extraApi } from "../api";

export function useExtraForm(onSaved: () => void) {
  const { t } = useTranslation("timetable");
  const user = useAuthUser();
  const teacher = schoolRole(user) === "teacher";
  const command = usePlanningCommand();
  const refresh = useWorkspaceRefresh();
  const prepared = useRef<{ key: string; revision: string } | null>(null);
  const [values, setValues] = useState({
    course: "",
    group: "",
    subject: "",
    teacher: teacher ? (personIdFor(user) ?? "") : "",
    room: "",
    starts: `${addDays(today(), 1)}T08:00`,
    ends: `${addDays(today(), 1)}T08:45`,
    note: "",
  });
  const versions = useRecordOptions("timetable_versions");
  const { years, resources } = useTeachingResources(values.starts.slice(0, 10), {
    enabled: !teacher,
  });
  const groups = { rows: resources.data?.groups ?? [] };
  const subjects = { rows: resources.data?.subjects ?? [] };
  const users = { rows: resources.data?.teachers.filter((row) => row.is_active) ?? [] };
  const rooms = { rows: resources.data?.rooms.filter((row) => row.is_active) ?? [] };
  const own = useTeachingChoices(teacher);
  const courses = own.courses;
  const course = courses.find(([id]) => id === values.course)?.[1];
  const selected = {
    group_id: teacher ? (course?.group_id ?? "") : values.group,
    subject_id: teacher ? (course?.subject_id ?? "") : values.subject,
    teacher_id: teacher ? (personIdFor(user) ?? "") : values.teacher,
  };
  const valid =
    Object.values(selected).every(Boolean) &&
    (teacher ||
      (groups.rows.some((row) => row.id === selected.group_id) &&
        subjects.rows.some((row) => row.id === selected.subject_id) &&
        users.rows.some((row) => row.id === selected.teacher_id))) &&
    !!values.starts &&
    !!values.ends &&
    values.starts.slice(0, 10) === values.ends.slice(0, 10) &&
    values.ends > values.starts &&
    Date.parse(schoolInstant(values.starts)) > Date.now();
  const save = useMutation({
    retry: false,
    networkMode: "always",
    gcTime: 0,
    mutationFn: async () => {
      if (!valid) throw new Error(t("extra.invalid"));
      const versionId = versions.rows[0]?.id;
      if (!teacher && !versionId) throw new Error(t("extra.noContext"));
      const payload = {
        ...selected,
        room_id: values.room || null,
        starts_at: schoolInstant(values.starts),
        ends_at: schoolInstant(values.ends),
        note: values.note.trim() || null,
      };
      const key = JSON.stringify(payload);
      if (prepared.current?.key !== key) {
        const revision = teacher
          ? (await requestApi.ownTeaching(today(), addDays(today(), 1), 0)).revision
          : (
              await request<VersionOverview>(
                "GET",
                `/api/v1/timetable/timetable-versions/${versionId}/overview`,
              )
            ).revision;
        prepared.current = { key, revision };
      }
      try {
        await command("extra-proposal", prepared.current.revision, payload, extraApi.create);
      } catch (error) {
        if (error instanceof Error && "reason" in error && error.reason === "stale_revision")
          prepared.current = null;
        throw error;
      }
    },
    onSuccess: async () => {
      await refresh();
      onSaved();
    },
  });
  return {
    values,
    setValues,
    groups,
    subjects,
    users,
    rooms,
    own,
    years,
    resources,
    courses,
    teacher,
    valid: valid && (teacher || versions.rows.length > 0),
    roomChoices: teacher ? own.rooms : rooms.rows.map((row) => [String(row.id), rowLabel(row)]),
    save: () => save.mutateAsync(),
  };
}
