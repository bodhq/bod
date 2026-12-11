import type { ClassbookEntriesRead, ScheduleLesson } from "@bod/api-client/types.gen";

import {
  Badge,
  BadgeGroup,
  Button,
  DateBadge,
  DisclosureSummary,
  ErrorState,
  Link,
  LoadingState,
  i18n as moduleI18n,
  Panel,
  PanelHeader,
  RecordDialog,
  ResourceManager,
  SaveStatus,
  Textarea,
  useConfirm,
  useTranslation as useModuleTranslation,
} from "@bod/core";

import { AttendanceRoster } from "../attendance/components/AttendanceRoster";
import { updateLesson } from "./api";
import { useLessonPage } from "./useLessonPage";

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
    noteOpen,
    setNoteOpen,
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
      <LoadingState>{moduleI18n.t("classbook:copy.loadingStudents")}</LoadingState>
    ) : attendanceQuery.isError ? (
      <ErrorState
        title={moduleI18n.t("classbook:copy.couldNotLoadStudents")}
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
      <p className="attendance-hint">
        {moduleI18n.t("classbook:copy.thisLessonHasNoParticipants")}
      </p>
    ));
  return (
    <Panel as="article" className="lesson-sheet">
      <div className="min-w-0">
        <div className="lesson-sheet-content">
          <PanelHeader
            level="h3"
            title={names.subjects?.[subject] ?? moduleI18n.t("classbook:copy.scheduledTeaching")}
            description={
              !own && teacherName ? t("journal.taughtBy", { name: teacherName }) : undefined
            }
          />
          <BadgeGroup className="mt-3">
            <Badge kind="time">
              {hour(starts)}
              {"–"}
              {hour(ends)}
            </Badge>
            <Badge kind="group">
              {names.teaching_groups?.[group] ?? moduleI18n.t("classbook:copy.studentGroup")}
            </Badge>
            {room && (
              <Badge kind="room">
                {names.rooms?.[room] ?? moduleI18n.t("classbook:copy.room")}
              </Badge>
            )}
            <Badge kind="status" tone={current?.status === "signed" ? "success" : "neutral"}>
              {status}
            </Badge>
            {current?.signed_at && (
              <DateBadge value={current.signed_at} label={moduleI18n.t("classbook:copy.signed2")} />
            )}
          </BadgeGroup>
          {prepareAttendance.isError && <ErrorState error={prepareAttendance.error} />}
          {writable && open ? (
            <form
              className="lesson-form"
              onSubmit={(event) => {
                event.preventDefault();
                save.mutate(false);
              }}
            >
              <Textarea
                label={moduleI18n.t("classbook:copy.lessonTopic")}
                rows={3}
                placeholder={moduleI18n.t("classbook:copy.whatDidYouTeachThisClassToday")}
                value={topic}
                onChange={(event) => setTopic(event.target.value)}
                required={false}
                maxLength={10000}
                disabled={busy}
              />
              <details
                className="lesson-note"
                open={noteOpen}
                onToggle={(event) => setNoteOpen(event.currentTarget.open)}
              >
                <DisclosureSummary tabIndex={0}>
                  {moduleI18n.t("classbook:copy.lessonNote")}
                </DisclosureSummary>
                <div className="mt-2">
                  {" "}
                  <Textarea
                    label={moduleI18n.t("classbook:copy.lessonNote")}
                    placeholder={moduleI18n.t("classbook:copy.optionalNote")}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    disabled={busy}
                    maxLength={10000}
                  />
                </div>
              </details>
              {roster}
              {current?.status === "signed" && (
                <Textarea
                  label={moduleI18n.t("classbook:copy.reasonForCorrection")}
                  value={correctionReason}
                  onChange={(event) => setCorrectionReason(event.target.value)}
                  required
                  maxLength={10000}
                  disabled={busy}
                />
              )}
              {save.isError && <ErrorState error={save.error} />}
              <div className="form-actions lesson-save-bar">
                <SaveStatus
                  pending={busy}
                  dirty={dirty}
                  saved={save.isSuccess}
                  error={save.isError}
                  idle={current ? "" : moduleI18n.t("classbook:copy.openTheLessonToLoadStudents")}
                />
                {!current && showAttendance ? (
                  <Button isLoading={busy} onClick={() => prepareAttendance.mutate()}>
                    {moduleI18n.t("classbook:copy.openLessonAndStudents")}
                  </Button>
                ) : (
                  <>
                    <Button
                      type="submit"
                      variant="secondary"
                      isLoading={busy}
                      disabled={showAttendance && !attendanceQuery.isSuccess}
                    >
                      {current?.status === "signed"
                        ? moduleI18n.t("classbook:copy.saveCorrection")
                        : moduleI18n.t("classbook:copy.saveRecord")}
                    </Button>
                    {can("classbook.write") && current?.status !== "signed" && (
                      <Button
                        tone="success"
                        disabled={
                          busy || !topic.trim() || (showAttendance && !attendanceQuery.isSuccess)
                        }
                        onClick={(event) => {
                          if (event.currentTarget.form?.reportValidity()) save.mutate(true);
                        }}
                      >
                        {moduleI18n.t("classbook:copy.saveAndSign")}
                      </Button>
                    )}
                  </>
                )}
              </div>
            </form>
          ) : (
            <div className="mt-4 space-y-3">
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
              <div className="flex flex-wrap gap-2">
                {writable && (
                  <Button variant="secondary" onClick={() => setOpen(true)}>
                    {moduleI18n.t("classbook:copy.editRecord")}
                  </Button>
                )}
              </div>
              {attendanceWritable && !writable ? (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    save.mutate(false);
                  }}
                >
                  {roster}
                  {save.isError && <ErrorState error={save.error} />}
                  <div className="form-actions lesson-save-bar">
                    <SaveStatus
                      pending={busy}
                      dirty={dirty}
                      saved={save.isSuccess}
                      error={save.isError}
                      idle={moduleI18n.t("classbook:copy.lessonAttendance")}
                    />
                    <Button type="submit" isLoading={busy} disabled={!attendanceQuery.isSuccess}>
                      {moduleI18n.t("classbook:copy.saveAttendance")}
                    </Button>
                  </div>
                </form>
              ) : (
                roster
              )}
            </div>
          )}
        </div>
      </div>
      {current && (canDiscard || can("audit.read")) && (
        <details className="px-3 pb-3">
          <DisclosureSummary tabIndex={0}>
            {moduleI18n.t("classbook:copy.otherLessonActions")}
          </DisclosureSummary>
          <div className="flex flex-wrap gap-2">
            {canDiscard && (
              <Button
                tone="danger"
                variant="secondary"
                disabled={busy || discard.isPending}
                onClick={() =>
                  confirm({
                    title: moduleI18n.t("classbook:copy.deleteTheEmptyDraft"),
                    description: moduleI18n.t("classbook:copy.onlyTheOpenRecordDraftWithoutA"),
                    confirmLabel: moduleI18n.t("classbook:copy.deleteDraft"),
                    destructive: true,
                    onConfirm: () => discard.mutateAsync(current.id),
                  })
                }
              >
                {moduleI18n.t("classbook:copy.deleteEmptyDraft")}
              </Button>
            )}
            {can("audit.read") && (
              <Link
                className="inline-flex min-h-11 items-center font-semibold text-(--color-primary-accessible)"
                href={`/app/settings/access?section=audit&entity=classbook_entries&record=${current.id}`}
              >
                {moduleI18n.t("classbook:copy.changeHistoryOfThisLesson")}
              </Link>
            )}
          </div>
        </details>
      )}
      {current && can("classbook.manage") && (
        <details
          className="px-5 pb-5 sm:px-6"
          onToggle={(event) => setAdminOpen(event.currentTarget.open)}
        >
          <DisclosureSummary tabIndex={0}>
            {moduleI18n.t("classbook:copy.manageThisLesson")}
          </DisclosureSummary>
          <div className="mt-4 space-y-4">
            {!writable && (
              <Button variant="secondary" onClick={() => setAdminEditor(true)}>
                {moduleI18n.t("classbook:copy.correctLessonRecord")}
              </Button>
            )}
            {adminOpen && (
              <ResourceManager
                resource={getResource("classbook_participants")}
                bound={{ classbook_entry_id: current.id }}
                createLabel={moduleI18n.t("classbook:copy.addLessonParticipant")}
              />
            )}
          </div>
        </details>
      )}
      {current && adminEditor && (
        <RecordDialog
          title={moduleI18n.t("classbook:copy.correctLessonRecord2")}
          editing
          initial={current}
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
