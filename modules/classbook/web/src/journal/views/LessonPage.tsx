import type { ClassbookEntriesRead, ScheduleLesson } from "@bod/api-client/types.gen";

import {
  Badge,
  Button,
  CancelButton,
  DateText,
  DisclosureSummary,
  ErrorState,
  Link,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordAttachments,
  RecordDialog,
  ResourceManager,
  SaveBar,
  SaveStatus,
  Textarea,
  useConfirm,
  useTranslation as useModuleTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { Clock3, MapPin } from "lucide-react";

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
  const confirm = useConfirm();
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
        title={[subjectName, groupName].join(", ")}
        description={
          <ValueGroup>
            <ValueText icon={<Clock3 size={15} />}>
              {hour(starts)}–{hour(ends)}
            </ValueText>
            {room && (
              <ValueText icon={<MapPin size={15} />}>
                {names.rooms?.[room] ?? t("copy.room")}
              </ValueText>
            )}
            <Badge kind="status" tone={signed ? "success" : "neutral"}>
              {status}
              {signed && current.signed_at && (
                <>
                  {" "}
                  <DateText value={current.signed_at} label={status} />
                </>
              )}
            </Badge>
            {!own && teacherName && (
              <ValueText>{t("journal.taughtBy", { name: teacherName })}</ValueText>
            )}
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
              maxLength={10000}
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
              maxLength={10000}
            />
          </div>
          {signed && (
            <Textarea
              label={t("copy.reasonForCorrection")}
              rows={2}
              value={correctionReason}
              onChange={(event) => setCorrectionReason(event.target.value)}
              required
              maxLength={10000}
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
          <p className="whitespace-pre-wrap leading-7">
            {current?.topic ||
              (!current && !own
                ? t("journal.awaitingTeacher")
                : t("copy.noLessonTopicHasBeenRecordedYet"))}
          </p>
          {current?.note && (
            <p className="whitespace-pre-wrap text-sm text-(--color-muted-foreground)">
              {current.note}
            </p>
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
              <NavigationButton
                size="default"
                disabled={busy || dirty}
                onClick={() => (writable ? setOpen(true) : setAdminEditor(true))}
              >
                {t(signed ? "copy.correctLessonRecord" : "copy.editRecord")}
              </NavigationButton>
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
        <details>
          <DisclosureSummary tabIndex={0}>{t("copy.otherLessonActions")}</DisclosureSummary>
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
                    onConfirm: () => discard.mutateAsync(current.id),
                  })
                }
              >
                {t("copy.deleteEmptyDraft")}
              </Button>
            )}
            {can("audit.read") && (
              <Link
                className="ui-link inline-flex min-h-11 items-center font-semibold"
                href={`/app/settings/access?section=audit&entity=classbook_entries&record=${current.id}`}
              >
                {t("copy.changeHistoryOfThisLesson")}
              </Link>
            )}
          </div>
        </details>
      )}
      {current && can("classbook.manage") && (
        <details onToggle={(event) => setAdminOpen(event.currentTarget.open)}>
          <DisclosureSummary tabIndex={0}>{t("copy.manageThisLesson")}</DisclosureSummary>
          <div className="mt-4 space-y-4">
            {adminOpen && (
              <ResourceManager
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
