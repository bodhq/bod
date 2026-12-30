import type { ActivityRead, ActivityResult, TeacherActivityRead } from "@bod/api-client";

import {
  Badge,
  Button,
  DateText,
  DetailList,
  DetailSection,
  ErrorState,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordAttachments,
  RecordShareButton,
  Stack,
  useConfirm,
  useTranslation,
  ViewSwitcher,
} from "@bod/core";
import { useTeachingContextChoices } from "@bod/school";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { activityQueries, useActivityActions } from "../../api";
import { ActivityContextEditor, PublishActivity, StartLive } from "../components/ActivityCommands";
import { ActivityGradeFlow } from "../components/ActivityGradeFlow";
import { ActivityResults } from "../components/ActivityResults";
import { ActivityBuilder } from "./ActivityBuilder";

export function ActivityDetail({
  activity,
  onChanged,
  onClose,
  onLive,
}: {
  activity: TeacherActivityRead;
  onChanged: (record: ActivityRead) => void;
  onClose: () => void;
  onLive: (id: string) => void;
}) {
  const { t } = useTranslation("assignments");
  const confirm = useConfirm();
  const actions = useActivityActions();
  const { capabilities, group_name, subject_name } = activity.context;
  const archive = () =>
    confirm({
      title: t("author.archiveTitle", { title: activity.title }),
      description: t("author.archiveHint"),
      confirmLabel: t("author.archive"),
      feedback: "archived",
      onConfirm: async () => {
        await actions.archive(activity.id, activity.revision);
        onClose();
      },
    });
  const { available } = useTeachingContextChoices();

  const results =
    activity.status === "published" &&
    activity.kind === "quiz" &&
    activity.delivery_mode === "self";
  const [tab, setTab] = useState(results ? "results" : "questions");
  const context = useQuery({
    ...activityQueries.context(activity.id),
    enabled: tab === "settings",
  });
  const [editing, edit] = useState<"revise" | "publish" | "context" | "live" | null>(null);
  const [grading, setGrading] = useState<{
    result: ActivityResult;
    name: string;
    offset: number;
  } | null>(null);
  const updated = (value: ActivityRead) => {
    edit(null);
    onChanged(value);
  };
  if (editing === "revise")
    return <ActivityBuilder previous={activity} onClose={() => edit(null)} onSaved={updated} />;
  if (editing === "publish")
    return <PublishActivity activity={activity} onClose={() => edit(null)} onSaved={updated} />;
  if (editing === "context")
    return <ActivityContextEditor activity={activity} onClose={() => edit(null)} />;
  if (editing === "live")
    return <StartLive activity={activity} onClose={() => edit(null)} onStarted={onLive} />;
  if (grading)
    return (
      <ActivityGradeFlow
        result={grading.result}
        name={grading.name}
        version={activity.id}
        offset={grading.offset}
        onClose={() => setGrading(null)}
      />
    );
  return (
    <Stack>
      <Panel stack>
        <PanelHeader
          variant="page"
          title={activity.title}
          description={[
            group_name,
            subject_name,
            activity.archived_at ? t("author.archived") : t(activity.status),
          ].join(", ")}
          actions={
            <>
              <NavigationButton size="default" onClick={onClose}>
                {t("back")}
              </NavigationButton>
              {capabilities.can_edit && (
                <Button variant="secondary" onClick={() => edit("revise")}>
                  {t("author.edit")}
                </Button>
              )}
              {capabilities.can_publish && (
                <Button onClick={() => edit("publish")}>{t("publish")}</Button>
              )}
              {capabilities.can_create_live_session && (
                <Button onClick={() => edit("live")}>{t("author.startLive")}</Button>
              )}
              {capabilities.can_create_revision && (
                <Button variant="secondary" onClick={() => edit("revise")}>
                  {t("author.revise")}
                </Button>
              )}
              {activity.status === "published" && !activity.archived_at && (
                <RecordShareButton
                  sourceType="activity_versions"
                  sourceId={activity.id}
                  title={activity.title}
                  status={activity.status}
                />
              )}
            </>
          }
        />
        <ViewSwitcher
          label={activity.title}
          value={tab}
          onChange={setTab}
          items={[
            ...(results ? [{ id: "results", title: t("author.results") }] : []),
            { id: "questions", title: t("author.questionsStep") },
            { id: "settings", title: t("author.settingsStep") },
          ]}
        />
        {tab === "settings" && (
          <>
            <DetailList
              items={[
                {
                  key: "status",
                  kind: "label" as const,
                  label: t("status"),
                  value: (
                    <Badge kind="status">
                      {activity.archived_at ? t("author.archived") : t(activity.status)}
                    </Badge>
                  ),
                },
                {
                  key: "version",
                  kind: "code" as const,
                  label: t("author.versionLabel"),
                  value: activity.number,
                },
                {
                  key: "kind",
                  kind: "label" as const,
                  label: t("author.kind"),
                  value: t(activity.kind === "quiz" ? "author.quiz" : "author.poll"),
                },
                {
                  key: "delivery",
                  label: t("author.delivery"),
                  value: t(activity.delivery_mode === "self" ? "author.self" : "activity.live"),
                },
                {
                  key: "due",
                  kind: "time" as const,
                  label: t("due"),
                  value: <DateText value={activity.due_at} includeTime />,
                },
              ]}
            />
            <RecordAttachments
              sourceType="activity_versions"
              sourceId={activity.id}
              sourceLabel={activity.title}
            />
          </>
        )}
        {tab === "settings" && (
          <DetailSection title={t("author.context")}>
            {context.isPending ? (
              <LoadingState />
            ) : context.error ? (
              <ErrorState error={context.error} onRetry={() => context.refetch()} />
            ) : context.data ? (
              <DetailList
                items={[
                  {
                    key: "lesson",
                    kind: "subject" as const,
                    label: t("host.lesson"),
                    value: t(
                      context.data.lesson_occurrence_id ? "author.linked" : "author.unlinked",
                    ),
                  },
                  {
                    key: "channel",
                    label: t("host.channel"),
                    value: t(context.data.channel_id ? "author.linked" : "author.unavailableLink"),
                  },
                ]}
              />
            ) : (
              <>
                <p>{t("author.noContext")}</p>
                {capabilities.can_edit && available && (
                  <div className="page-actions">
                    <Button variant="secondary" onClick={() => edit("context")}>
                      {t("author.connect")}
                    </Button>
                  </div>
                )}
              </>
            )}
          </DetailSection>
        )}
        {tab === "settings" && capabilities.can_archive && (
          <div className="page-actions">
            <Button variant="secondary" onClick={archive}>
              {t("author.archive")}
            </Button>
          </div>
        )}
        {tab === "questions" &&
          activity.questions.map((question, index) => (
            <DetailSection
              key={question.id}
              title={t("activity.questionNumber", { number: index + 1 })}
            >
              <p>{question.prompt}</p>
              <ul>
                {question.options.map((option) => (
                  <li key={option}>{option}</li>
                ))}
              </ul>
              {question.correct_option != null && (
                <p>{t("activity.correctAnswer", { answer: question.correct_option })}</p>
              )}
            </DetailSection>
          ))}
      </Panel>
      {results && tab === "results" && (
        <ActivityResults
          activity={activity}
          onGrade={(result, name, offset) => setGrading({ result, name, offset })}
        />
      )}
    </Stack>
  );
}
