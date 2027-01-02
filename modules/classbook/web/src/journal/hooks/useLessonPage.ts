import type { ClassbookEntriesRead, LessonDetail, ScheduleLesson } from "@bod/api-client/types.gen";

import {
  timeLabel as hour,
  i18n as moduleI18n,
  personIdFor,
  useAuthStore,
  useAuthUser,
  useCommandSession,
  useTranslation as useModuleTranslation,
  usePermissions,
  useRecordCatalog,
  useUnsavedChanges,
  useWorkspaceRefresh,
  workspaceKey,
} from "@bod/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { saveAttendance } from "../../attendance/api";
import { useAttendanceDrafts } from "../../attendance/hooks/useAttendanceDrafts";
import {
  deleteEmptyLesson,
  getLessonDetail,
  recordScheduledLesson,
  signLesson,
  updateLesson,
} from "../api";

export function useLessonPage({
  entry,
  lesson,
  onDirtyChange,
}: {
  entry?: ClassbookEntriesRead;
  lesson?: ScheduleLesson;
  onDirtyChange: (key: string, dirty: boolean) => void;
}) {
  useModuleTranslation("classbook");
  const { getResource } = useRecordCatalog();
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminEditor, setAdminEditor] = useState(false);
  const user = useAuthUser();
  const checkSession = useCommandSession();
  const can = usePermissions();
  const refresh = useWorkspaceRefresh();
  const client = useQueryClient();
  const discard = useMutation({
    onMutate: () => useAuthStore.getState().sessionVersion,
    mutationFn: (id: string) => {
      checkSession();
      return deleteEmptyLesson(id);
    },
    onSuccess: async (_data, _id, version) => {
      if (version === useAuthStore.getState().sessionVersion) await refresh();
    },
  });
  const [persisted, setPersisted] = useState<ClassbookEntriesRead | null>(null);
  const current = persisted ?? entry;
  const [topic, setTopic] = useState(entry?.topic ?? "");
  const [note, setNote] = useState(entry?.note ?? "");
  const [correctionReason, setCorrectionReason] = useState("");
  const [open, setOpen] = useState(!entry || entry.status === "draft");
  const teacher = current?.actual_teacher_id ?? lesson?.teacher_id;
  const own = teacher === personIdFor(user);
  const writable =
    can("classbook.write") && own && (current?.status !== "signed" || can("classbook.correct"));
  const showAttendance = (own && can("attendance.mark")) || can("classbook.manage");
  const attendanceWritable =
    own && can("attendance.mark") && (current?.status !== "signed" || can("classbook.correct"));
  const attendanceQuery = useQuery({
    queryKey: [...workspaceKey, "lesson-detail", current?.id],
    queryFn: ({ signal }) => getLessonDetail(current?.id ?? "", signal),
    enabled: !!current && showAttendance && !discard.isPending && !discard.isSuccess,
  });
  const participants = attendanceQuery.data?.participants ?? [];
  const attendance = useAttendanceDrafts(participants);
  const dirty =
    (writable &&
      (topic !== (current?.topic ?? "") || note !== (current?.note ?? "") || !!correctionReason)) ||
    (attendanceWritable && attendance.dirty);
  useUnsavedChanges(dirty);
  const draftKey = entry?.id ?? `${lesson?.timetable_entry_id}:${lesson?.scheduled_date}`;
  useEffect(() => {
    onDirtyChange(draftKey, dirty);
    return () => onDirtyChange(draftKey, false);
  }, [draftKey, dirty, onDirtyChange]);
  const save = useMutation({
    mutationFn: async (sign: boolean) => {
      checkSession();
      if (sign && !topic.trim())
        throw new Error(moduleI18n.t("classbook:copy.enterTheLessonTopic"));
      if (current && showAttendance && !attendanceQuery.isSuccess)
        throw new Error(moduleI18n.t("classbook:copy.loadTheStudentListFirst"));
      let saved: ClassbookEntriesRead;
      if (current)
        saved = writable
          ? await updateLesson(current, {
              topic: topic.trim(),
              note,
              correction_reason: correctionReason,
            })
          : current;
      else if (lesson) saved = await recordScheduledLesson(lesson, topic.trim(), note);
      else throw new Error(moduleI18n.t("classbook:copy.couldNotIdentifyTheLesson"));
      checkSession();
      setPersisted(saved);
      if (attendanceWritable && participants.length && (attendance.dirty || attendance.missing)) {
        const stored = await saveAttendance(saved.id, attendance.records);
        checkSession();
        const byStudent = new Map(stored.map((record) => [record.student_id, record]));
        client.setQueryData<LessonDetail>(
          [...workspaceKey, "lesson-detail", saved.id],
          (previous) =>
            previous
              ? {
                  ...previous,
                  lesson: { ...previous.lesson, ...saved },
                  participants: previous.participants.map((person) => ({
                    ...person,
                    attendance: byStudent.get(person.student_id) ?? person.attendance,
                  })),
                }
              : previous,
        );
        attendance.reset();
      }
      setTopic(saved.topic ?? "");
      setNote(saved.note ?? "");
      setCorrectionReason("");
      if (sign) {
        const signed = await signLesson(saved.id);
        checkSession();
        setPersisted(signed);
      }
      if (sign || saved.status === "signed") setOpen(false);
      await refresh();
    },
  });
  const prepareAttendance = useMutation({
    mutationFn: async () => {
      checkSession();
      let saved = current;
      if (!saved && lesson) saved = await recordScheduledLesson(lesson, topic, note);
      else if (saved && dirty)
        saved = await updateLesson(saved, { topic, note, correction_reason: correctionReason });
      if (!saved) throw new Error(moduleI18n.t("classbook:copy.couldNotOpenTheLesson"));
      checkSession();
      setPersisted(saved);
      setTopic(saved.topic ?? "");
      setNote(saved.note ?? "");
      await refresh();
    },
  });
  const busy = save.isPending || prepareAttendance.isPending || discard.isPending;
  const starts = current?.starts_at ?? lesson?.starts_at ?? "";
  const ends = current?.ends_at ?? lesson?.ends_at ?? "";
  const subject = current?.subject_id ?? lesson?.subject_id ?? "";
  const group = current?.group_id ?? lesson?.group_id ?? "";
  const room = current ? current.actual_room_id : lesson?.room_id;
  const status =
    current?.status === "signed"
      ? moduleI18n.t("classbook:copy.signed2")
      : current
        ? moduleI18n.t("classbook:copy.draft")
        : moduleI18n.t("classbook:copy.waitingForARecord");
  return {
    getResource,
    adminOpen,
    setAdminOpen,
    adminEditor,
    setAdminEditor,
    can,
    refresh,
    setPersisted,
    current,
    topic,
    setTopic,
    note,
    setNote,
    correctionReason,
    setCorrectionReason,
    open,
    setOpen,
    own,
    writable,
    dirty,
    save,
    discard,
    prepareAttendance,
    busy,
    starts,
    ends,
    hour,
    subject,
    teacher,
    group,
    room,
    status,
    showAttendance,
    attendanceWritable,
    attendanceQuery,
    participants,
    attendance,
  };
}
