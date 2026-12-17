import type { ChannelRead, FormVersionRead, ScheduleLesson } from "@bod/api-client";
import type { ChannelChoiceProps, LessonChoiceProps } from "@bod/school";
import type { ComponentType } from "react";

import {
  Button,
  ButtonLink,
  CommandForm,
  DateText,
  DetailList,
  DetailSection,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  useExtension,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useFormActions } from "../../library/api";
import { formContextQuery } from "../api";

export function FormContext({ form, onEdit }: { form: FormVersionRead; onEdit: () => void }) {
  const { t } = useTranslation("forms");
  const can = usePermissions();
  const LessonChoice = useExtension<ComponentType<LessonChoiceProps>>("records.lesson-choice");
  const ChannelChoice = useExtension<ComponentType<ChannelChoiceProps>>("records.channel-choice");
  const context = useQuery({
    ...formContextQuery(form.id),
    enabled: !!form.can_manage || can("forms.read"),
  });
  const canLink =
    form.can_manage && form.status === "draft" && (can("forms.write") || can("forms.manage"));
  if (!form.can_manage && !can("forms.read")) return null;
  return (
    <Panel>
      <PanelHeader title={t("context.title")} description={t("context.hint")} />
      {context.isPending ? (
        <LoadingState />
      ) : context.error ? (
        <ErrorState error={context.error} onRetry={() => context.refetch()} />
      ) : context.data ? (
        <>
          <DetailList
            items={[
              {
                key: "lesson",
                label: t("context.lesson"),
                value: t(context.data.lesson_occurrence_id ? "context.linked" : "context.unlinked"),
              },
              {
                key: "channel",
                label: t("context.channel"),
                value: t(context.data.channel_id ? "context.linked" : "context.unavailable"),
              },
              {
                key: "created",
                label: t("context.created"),
                value: <DateText value={context.data.created_at} includeTime />,
              },
            ]}
          />
          {context.data.channel_id && (
            <div className="page-actions">
              <ButtonLink variant="secondary" href="/app/communication">
                {t("context.openMessages")}
              </ButtonLink>
            </div>
          )}
        </>
      ) : (
        <>
          <p>{t("context.empty")}</p>
          {canLink &&
            ((LessonChoice && can("timetable.read")) ||
              (ChannelChoice && can("communication.use"))) && (
              <div className="page-actions">
                <Button variant="secondary" onClick={onEdit}>
                  {t("context.add")}
                </Button>
              </div>
            )}
        </>
      )}
    </Panel>
  );
}

export function FormContextEditor({
  form,
  onClose,
}: {
  form: FormVersionRead;
  onClose: () => void;
}) {
  const { t } = useTranslation("forms");
  const can = usePermissions();
  const actions = useFormActions();
  const LessonChoice = useExtension<ComponentType<LessonChoiceProps>>("records.lesson-choice");
  const ChannelChoice = useExtension<ComponentType<ChannelChoiceProps>>("records.channel-choice");
  const [revision] = useState(form.revision);
  const [lesson, setLesson] = useState<ScheduleLesson | null>(null);
  const [channel, setChannel] = useState<ChannelRead | null>(null);
  return (
    <CommandForm
      recoverable
      title={t("context.add")}
      values={{ lesson, channel }}
      onClose={onClose}
      disabled={!lesson && !channel}
      submitLabel={t("context.save")}
      onSubmit={() => {
        if (!lesson && !channel) throw new Error(t("context.choose"));
        return actions.context(form.id, {
          expected_revision: revision,
          ...(lesson
            ? lesson.lesson_occurrence_id
              ? { lesson_occurrence_id: lesson.lesson_occurrence_id }
              : {
                  timetable_entry_id: lesson.timetable_entry_id,
                  scheduled_date: lesson.scheduled_date,
                }
            : {}),
          ...(channel ? { channel_id: channel.id } : {}),
        });
      }}
    >
      <p>{t("context.validationHint")}</p>
      <p>{t("context.permanentHint")}</p>
      {LessonChoice && can("timetable.read") && (
        <DetailSection title={t("context.lesson")}>
          <LessonChoice value={lesson} onChange={setLesson} />
        </DetailSection>
      )}
      {ChannelChoice && can("communication.use") && (
        <DetailSection title={t("context.channel")}>
          <ChannelChoice value={channel} onChange={setChannel} />
        </DetailSection>
      )}
    </CommandForm>
  );
}
