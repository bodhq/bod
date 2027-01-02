import type {
  Announcement,
  AnnouncementPlan,
  LessonNotice,
  LessonNoticePlan,
} from "@bod/api-client";

import { zAnnouncement } from "@bod/api-client/zod.gen";
import {
  Button,
  Checkbox,
  CommandForm,
  EmptyState,
  ErrorState,
  LoadingState,
  requireValue,
  Select,
  toast,
  useAuthStore,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { Megaphone } from "lucide-react";
import { useState } from "react";

import { useChannelDirectory } from "../../teams/api";
import { usePublishNotice } from "../api";

type Props = { sourceId: string; lesson: boolean; title: string };
const maxChannels = requireValue(zAnnouncement.shape.channel_ids.toJSONSchema().maxItems);

export function ChannelAnnouncement(props: Props) {
  const session = useAuthStore((state) => state.sessionVersion);
  return (
    <AnnouncementButton key={JSON.stringify([session, props.sourceId, props.lesson])} {...props} />
  );
}

function AnnouncementButton(props: Props) {
  const { t } = useTranslation("communication");
  const [show, setShow] = useState(false);
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setShow(true)}>
        <Megaphone size={16} />
        {t(props.lesson ? "notice.lesson" : "notice.announce")}
      </Button>
      {show && <PublishDialog {...props} close={() => setShow(false)} />}
    </>
  );
}

function PublishDialog({ sourceId, title, lesson, close }: Props & { close: () => void }) {
  const { t } = useTranslation("communication");
  const directory = useChannelDirectory();
  const [chosen, setChosen] = useState<string[]>([]);
  const [ack, setAck] = useState(false);
  const actions = usePublishNotice();
  const options = [...directory.channels.values()].filter(
    (row) => row.can_write && !row.archived_at,
  );
  const teamNames = new Map(directory.teams.data?.map((row) => [row.id, row.name]));
  const selection: Announcement | LessonNotice = lesson
    ? { change_id: sourceId, channel_id: chosen[0] ?? "" }
    : { assignment_id: sourceId, channel_ids: chosen, require_acknowledgement: ack };
  const ready =
    !!chosen.length &&
    chosen.every((id) => options.some((row) => row.id === id)) &&
    !directory.error;
  const plan = useQuery({
    queryKey: ["communication", "publish-notice", selection],
    enabled: ready,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const result = await actions.preview(selection, signal);
      const validCount = (count: number) => Number.isSafeInteger(count) && count >= 0;
      const matches =
        "change_id" in selection
          ? "recipient_count" in result &&
            validCount(result.recipient_count) &&
            result.context?.open_target?.resource === "lesson_changes" &&
            result.context.open_target.record_id === selection.change_id
          : "audiences" in result &&
            Object.keys(result.audiences).length === chosen.length &&
            chosen.every((id) => validCount(result.audiences[id] ?? -1));
      if (!matches || !result.preview_revision?.trim()) throw new Error(t("teamRosterChanged"));
      return result;
    },
  });
  const submit = async () => {
    if (!plan.data || !ready || plan.isFetching || plan.error)
      throw new Error(t("teamRosterChanged"));
    await actions.publish(selection, plan.data.preview_revision);
    toast.success(t("notice.sent"));
  };
  const estimate: AnnouncementPlan | LessonNoticePlan | undefined = plan.data;
  return (
    <CommandForm
      feedback={false}
      presentation="dialog"
      title={t(lesson ? "notice.lesson" : "notice.announce")}
      values={selection}
      onClose={close}
      disabled={!ready || plan.isFetching || !plan.isSuccess}
      onSubmit={submit}
      submitLabel={t("send")}
    >
      <strong>{title}</strong>
      {directory.pending ? (
        <LoadingState />
      ) : directory.error ? (
        <ErrorState error={directory.error} onRetry={directory.retry} />
      ) : !options.length ? (
        <EmptyState title={t("channelChoice.empty")} />
      ) : (
        <>
          {lesson ? (
            <Select
              searchable
              label={t("channel")}
              value={chosen[0] ?? ""}
              onValueChange={(id) => setChosen(id ? [id] : [])}
            >
              <option value="">{t("channelChoice.choose")}</option>
              {options.map((row) => (
                <option
                  data-short-label={row.name}
                  data-category={teamNames.get(row.team_id)}
                  key={row.id}
                  value={row.id}
                >
                  {teamNames.get(row.team_id)} / {row.name}
                </option>
              ))}
            </Select>
          ) : (
            <>
              {options.map((row) => (
                <Checkbox
                  key={row.id}
                  checked={chosen.includes(row.id)}
                  disabled={!chosen.includes(row.id) && chosen.length >= maxChannels}
                  label={[
                    teamNames.get(row.team_id),
                    row.name,
                    estimate && "audiences" in estimate && estimate.audiences[row.id] != null
                      ? t("notice.people", { count: estimate.audiences[row.id] ?? 0 })
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" / ")}
                  onChange={(event) =>
                    setChosen(
                      event.target.checked
                        ? [...chosen, row.id]
                        : chosen.filter((id) => id !== row.id),
                    )
                  }
                />
              ))}
              <Checkbox
                label={t("notice.require")}
                checked={ack}
                onChange={(event) => setAck(event.target.checked)}
              />
            </>
          )}
          {plan.isFetching ? (
            <LoadingState layout="inline" />
          ) : plan.isError ? (
            <ErrorState error={plan.error} onRetry={plan.refetch} />
          ) : (
            estimate &&
            "recipient_count" in estimate && (
              <p role="status">{t("notice.people", { count: estimate.recipient_count })}</p>
            )
          )}
        </>
      )}
    </CommandForm>
  );
}
