import type { ClassbookEntriesRead, ScheduleLesson } from "@bod/api-client/types.gen";

import { zClassbookEntriesCreate, zClassbookEntriesPatch } from "@bod/api-client/zod.gen";
import {
  Badge,
  Button,
  CancelButton,
  DateText,
  DetailSection,
  DisclosureSummary,
  ErrorState,
  ItemTitle,
  LoadingState,
  NavigationButton,
  NavigationLink,
  Panel,
  PanelHeader,
  RecordAttachments,
  RecordDialog,
  ResourceManager,
  SaveBar,
  SaveStatus,
  SupportingText,
  schoolDay,
  Textarea,
  useConfirm,
  useTranslation as useModuleTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";

import { AttendanceRoster } from "../../attendance/components/AttendanceRoster";
import { updateLesson } from "../api";
import { useLessonPage } from "../hooks/useLessonPage";
import { LinkLessonButton } from "../linking/components/LinkLesson";

export function LessonPage({
  entry,
  lesson,
  onDirtyChange,
  names,
}: {
  entry?: ClassbookEntriesRead;
  lesson?: ScheduleLesson;
  onDirtyChange: (key: string, dirty: boolean) => void;
  names: Record<string, Record<string, string>>;
}) {
  const { t } = useModuleTranslation("classbook");
  const {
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
  } = useLessonPage({ entry, lesson, onDirtyChange });
  const entrySchema = current ? zClassbookEntriesPatch : zClassbookEntriesCreate;
  const confirm = useConfirm();
  const gradebook =
    own && group && subject && starts && can("grading.write") && lesson?.change_type !== "cancelled"
      ? `/app/grading?${new URLSearchParams({ group, subject, entryDay: schoolDay(starts) })}`
      : undefined;
  const teacherName = names.users?.[teacher ?? ""];
  const canDiscard =
    own &&
    writable &&
    current?.status === "draft" &&
    !current.topic?.trim() &&
    !current.note?.trim() &&
    attendanceQuery.isSuccess &&
    participants.every((person) => !person.attendance) &&
    !dirty;
  const roster =
    showAttendance &&
    current &&
    (attendanceQuery.isPending ? (
      <LoadingState>{t("copy.loadingStudents")}</LoadingState>
    ) : attendanceQuery.isError ? (
      <ErrorState
        title={t("copy.couldNotLoadStudents")}
        error={attendanceQuery.error}
        onRetry={() => attendanceQuery.refetch()}
      />
    ) : participants.length ? (
      <AttendanceRoster
        participants={participants}
        records={attendance.records}
        onChange={attendance.change}
        disabled={busy}
        readOnly={!attendanceWritable || (writable && !open)}
        maxMinutes={(Date.parse(ends) - Date.parse(starts)) / 60000}
      />
    ) : (
      <p className="attendance-hint">{t("copy.thisLessonHasNoParticipants")}</p>
    ));
  const stickyActions = !!roster && attendanceQuery.isSuccess && participants.length > 0;
  const groupName = names.teaching_groups?.[group] ?? t("copy.studentGroup");
  const subjectName = names.subjects?.[subject] ?? t("copy.scheduledTeaching");
  const signed = current?.status === "signed";
  const canCorrectAsManager =
    !!current && !writable && can("classbook.manage") && (!signed || can("classbook.correct"));
  const waitingForStudents = showAttendance && !attendanceQuery.isSuccess;
  const needsDraft = !current && showAttendance;
  const closeCorrection = () => {
    setTopic(current?.topic ?? "");
    setNote(current?.note ?? "");
    setCorrectionReason("");
    attendance.reset();
    save.reset();
    setOpen(false);
  };
  return (
    <Panel as="article" className="lesson-sheet">
      <PanelHeader
        variant="page"
        title={[subjectName, groupName].join(", ")}
        actions={
          gradebook &&
          (busy ? (
            <NavigationButton size="default" disabled>
              {t("journal.gradebook")}
            </NavigationButton>
          ) : (
            <NavigationLink href={gradebook}>{t("journal.gradebook")}</NavigationLink>
          ))
        }
        description={
          <ValueGroup>
            <ValueText kind="time">
              {hour(starts)}–{hour(ends)}
            </ValueText>
            {room && <ValueText kind="room">{names.rooms?.[room] ?? t("copy.room")}</ValueText>}
            {!own && teacherName && (
              <ValueText kind="person">{t("journal.taughtBy", { name: teacherName })}</ValueText>
            )}
            <Badge kind="status" tone={signed ? "success" : "neutral"}>
              {status}
            </Badge>
            {signed && current.signed_at && <DateText value={current.signed_at} label={status} />}
          </ValueGroup>
        }
      />
      {prepareAttendance.isError && <ErrorState error={prepareAttendance.error} />}
      {writable && open ? (
        <form
          className="lesson-form ui-data-group"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy) return;
            if (needsDraft) prepareAttendance.mutate();
            else if (!waitingForStudents) save.mutate(false);
          }}
        >
          <div className="lesson-fields">
            <Textarea
              label={t("copy.lessonTopic")}
              rows={1}
              autoGrow
              placeholder={t(
                needsDraft || signed ? "copy.whatDidYouTeachThisClassToday" : "journal.topicHint",
              )}
              value={topic}
              onChange={(event) => setTopic(event.target.value)}
              maxLength={entrySchema.shape.topic.unwrap().unwrap().maxLength ?? undefined}
              disabled={busy}
            />
            <Textarea
              label={t("copy.lessonNote")}
              rows={1}
              autoGrow
              placeholder={t("copy.optionalNote")}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              disabled={busy}
              maxLength={entrySchema.shape.note.unwrap().unwrap().maxLength ?? undefined}
            />
          </div>
          {signed && (
            <Textarea
              label={t("copy.reasonForCorrection")}
              description={t("copy.reasonAudit")}
              rows={2}
              value={correctionReason}
              onChange={(event) => setCorrectionReason(event.target.value)}
              required
              maxLength={
                zClassbookEntriesPatch.shape.correction_reason.unwrap().unwrap().maxLength ??
                undefined
              }
              disabled={busy}
            />
          )}
          {roster}
          {needsDraft && save.isError && <ErrorState error={save.error} />}
          <SaveBar className="lesson-save-bar" sticky={stickyActions}>
            {needsDraft ? (
              <>
                <p className="attendance-hint">{t("journal.openHint")}</p>
                <Button type="submit" isLoading={busy}>
                  {t("journal.openDraft")}
                </Button>
              </>
            ) : (
              <>
                <SaveStatus
                  pending={busy}
                  dirty={dirty}
                  saved={save.isSuccess}
                  error={save.error}
                />
                {signed && (
                  <CancelButton
                    disabled={busy}
                    dirty={dirty}
                    onClick={() =>
                      dirty
                        ? confirm({
                            title: t("copy.discardTheLessonDraft"),
                            description: t("journal.cancelEdit"),
                            confirmLabel: t("copy.discardChanges"),
                            destructive: true,
                            onConfirm: closeCorrection,
                          })
                        : closeCorrection()
                    }
                  />
                )}
                <Button
                  type="submit"
                  variant={signed ? "primary" : "secondary"}
                  aria-label={signed ? t("copy.saveCorrection") : t("copy.saveRecord")}
                  isLoading={save.isPending && !save.variables}
                  disabled={busy || waitingForStudents}
                >
                  {signed ? (
                    t("copy.saveCorrection")
                  ) : (
                    <>
                      <span className="lesson-wide-action">{t("copy.saveRecord")}</span>
                      <span className="lesson-short-action">{t("journal.save")}</span>
                    </>
                  )}
                </Button>
                {!signed && (
                  <Button
                    tone="success"
                    aria-label={t("copy.saveAndSign")}
                    isLoading={save.isPending && save.variables}
                    disabled={busy || !topic.trim() || waitingForStudents}
                    title={!topic.trim() ? t("copy.enterTheLessonTopic") : undefined}
                    onClick={(event) => {
                      if (event.currentTarget.form?.reportValidity()) save.mutate(true);
                    }}
                  >
                    <span className="lesson-wide-action">{t("copy.saveAndSign")}</span>
                    <span className="lesson-short-action">{t("journal.sign")}</span>
                  </Button>
                )}
              </>
            )}
          </SaveBar>
        </form>
      ) : (
        <div className="ui-stack ui-data-group" data-compact="true">
          <ItemTitle>{t("copy.lessonTopic")}</ItemTitle>
          <p className="whitespace-pre-wrap leading-7">
            {current?.topic ||
              (!current && !own
                ? t("journal.awaitingTeacher")
                : t("copy.noLessonTopicHasBeenRecordedYet"))}
          </p>
          {current?.note && (
            <DetailSection title={t("copy.lessonNote")}>
              <SupportingText className="whitespace-pre-wrap">{current.note}</SupportingText>
            </DetailSection>
          )}
          {current &&
            !writable &&
            can("classbook.manage") &&
            (!signed || !can("classbook.correct")) && (
              <p className="panel-description">
                {t(
                  signed
                    ? "journal.signedCorrection"
                    : own
                      ? "journal.managerDraft"
                      : "journal.otherTeacherDraft",
                )}
              </p>
            )}
          {(writable || canCorrectAsManager) && (
            <div>
              <Button
                variant="secondary"
                disabled={busy || dirty}
                onClick={() => (writable ? setOpen(true) : setAdminEditor(true))}
              >
                {t(signed ? "copy.correctLessonRecord" : "copy.editRecord")}
              </Button>
            </div>
          )}
          {attendanceWritable && !writable ? (
            <form
              className="lesson-form"
              onSubmit={(event) => {
                event.preventDefault();
                save.mutate(false);
              }}
            >
              {roster}
              <SaveBar className="lesson-save-bar" sticky={stickyActions}>
                <SaveStatus
                  pending={busy}
                  dirty={dirty}
                  saved={save.isSuccess}
                  error={save.error}
                  idle={t("copy.lessonAttendance")}
                />
                <Button type="submit" isLoading={busy} disabled={!attendanceQuery.isSuccess}>
                  {t("copy.saveAttendance")}
                </Button>
              </SaveBar>
            </form>
          ) : (
            roster
          )}
        </div>
      )}

      {current && (can("classbook.read") || can("classbook.manage")) && (
        <RecordAttachments
          sourceType="classbook_entries"
          sourceId={current.id}
          sourceLabel={current.topic ?? subject}
          editable={writable || can("classbook.manage")}
        />
      )}
      {current && (own || can("classbook.manage")) && (
        <LinkLessonButton entry={current} disabled={busy || dirty} onLinked={setPersisted} />
      )}
      {current && (canDiscard || can("audit.read")) && (
        <DetailSection title={t("copy.otherLessonActions")}>
          <div className="flex flex-wrap gap-2">
            {canDiscard && (
              <Button
                tone="danger"
                variant="secondary"
                disabled={busy || discard.isPending}
                onClick={() =>
                  confirm({
                    title: t("copy.deleteTheEmptyDraft"),
                    description: t("copy.onlyTheOpenRecordDraftWithoutA"),
                    confirmLabel: t("copy.deleteDraft"),
                    destructive: true,
                    feedback: "removed",
                    onConfirm: () => discard.mutateAsync(current.id),
                  })
                }
              >
                {t("copy.deleteEmptyDraft")}
              </Button>
            )}
            {can("audit.read") && (
              <NavigationLink
                href={`/app/settings/access?section=audit&entity=classbook_entries&record=${current.id}`}
              >
                {t("copy.changeHistoryOfThisLesson")}
              </NavigationLink>
            )}
          </div>
        </DetailSection>
      )}
      {current && can("classbook.manage") && (
        <details onToggle={(event) => setAdminOpen(event.currentTarget.open)}>
          <DisclosureSummary tabIndex={0}>{t("copy.manageThisLesson")}</DisclosureSummary>
          <div className="mt-4 space-y-4">
            {adminOpen && (
              <ResourceManager
                headerVariant="section"
                resource={getResource("classbook_participants")}
                bound={{ classbook_entry_id: current.id }}
                createLabel={t("copy.addLessonParticipant")}
              />
            )}
          </div>
        </details>
      )}
      {current && canCorrectAsManager && adminEditor && (
        <RecordDialog
          title={t(signed ? "copy.correctLessonRecord" : "copy.editRecord")}
          description={signed ? t("copy.reasonAudit") : undefined}
          editing
          initial={{ ...current, correction_reason: "" }}
          fields={getResource("classbook_entries")
            .fields.filter((field) =>
              [
                "topic",
                "note",
                ...(current.status === "signed" ? ["correction_reason"] : []),
              ].includes(field.name),
            )
            .map((field) => ({
              ...field,
              required: field.name === "correction_reason" || field.required,
            }))}
          onClose={() => setAdminEditor(false)}
          onSave={async (body) => {
            const saved = await updateLesson(current, body, true);
            setPersisted(saved);
            setTopic(saved.topic ?? "");
            setNote(saved.note ?? "");
            await refresh();
            setAdminEditor(false);
          }}
        />
      )}
    </Panel>
  );
}
