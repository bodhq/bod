import type { ChannelCreate, ChannelRead, TeamRead } from "@bod/api-client";

import { zChannelCreate, zTeamCreate } from "@bod/api-client/zod.gen";
import {
  Checkbox,
  ChoiceGroup,
  CommandForm,
  DatePicker,
  DetailList,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Select,
  Stack,
  today,
  useAuthUser,
  useTranslation,
} from "@bod/core";
import { schoolRole, useTeachingChoices } from "@bod/school";
import { LockKeyhole, Megaphone, MessagesSquare } from "lucide-react";
import { useState } from "react";

import { InvitePicker, PeoplePicker } from "../../people/components/PeoplePicker";
import { memberLimits } from "../../people/selection";
import { useTeachingTeamPreview, useTeamActions, useTeamMembers, useTeams } from "../api";

export function TeamForm({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (team: TeamRead) => void;
}) {
  const { t } = useTranslation("communication");
  const user = useAuthUser();
  const actions = useTeamActions();
  const [values, set] = useState({
    name: "",
    kind: "project" as "project" | "teaching",
    course: "",
    date: today(),
    selectionMade: false,
    memberIds: [] as string[],
  });
  const choices = useTeachingChoices(values.date, schoolRole(user) === "teacher");
  const course = choices.data?.find(
    (row) => `${row.group_id}:${row.subject_id}:${row.school_year_id}` === values.course,
  );
  const preview = useTeachingTeamPreview(values.kind === "teaching" ? course : undefined);
  const memberLimit = Math.min(preview.data?.member_limit ?? memberLimits.team, memberLimits.team);
  const available = (preview.data?.students ?? []).filter(
    (person) => person.account_active && !person.activation_pending && person.user_id !== user?.id,
  );
  const teachingMembers = values.selectionMade
    ? values.memberIds
    : available.filter((row) => row.suggested).map((row) => row.user_id);
  const membersValid =
    values.kind === "project"
      ? values.memberIds.length <= memberLimits.team
      : !!course &&
        preview.isSuccess &&
        !preview.isFetching &&
        teachingMembers.length <= memberLimit;
  return (
    <CommandForm
      feedback="created"
      size="standard"
      title={t("newTeam")}
      values={values}
      onClose={onClose}
      onSaved={(result) => onCreated(result as TeamRead)}
      submitLabel={t("createTeam")}
      disabled={!values.name.trim() || !membersValid}
      recoverable
      onSubmit={() =>
        actions.create({
          name: values.name.trim(),
          kind: values.kind,
          member_ids: values.kind === "project" ? values.memberIds : teachingMembers,
          ...(values.kind === "teaching" && course
            ? {
                school_year_id: course.school_year_id,
                group_id: course.group_id,
                subject_id: course.subject_id,
                context_date: values.date,
                expected_preview_revision: preview.data?.preview_revision,
              }
            : {}),
        })
      }
      steps={[
        {
          title: t("workspace.teamBasics"),
          complete: !!values.name.trim(),
          content: (
            <>
              <Input
                label={t("name")}
                value={values.name}
                maxLength={zTeamCreate.shape.name.maxLength ?? undefined}
                required
                onChange={(event) => set({ ...values, name: event.target.value })}
              />
              {schoolRole(user) === "teacher" && choices.allowed && (
                <ChoiceGroup
                  label={t("teamKind")}
                  showLabel
                  value={values.kind}
                  onChange={(kind) => set({ ...values, kind, memberIds: [], selectionMade: false })}
                  options={[
                    { value: "project", label: t("projectTeam") },
                    { value: "teaching", label: t("teachingTeam") },
                  ]}
                />
              )}
            </>
          ),
        },
        {
          title: t("teamMembers"),
          complete: membersValid,
          content: (
            <Stack className="communication-team-members">
              {values.kind === "project" ? (
                <InvitePicker
                  limit={memberLimits.team}
                  value={values.memberIds}
                  onChange={(memberIds) => set({ ...values, memberIds })}
                  exclude={user ? [user.id] : []}
                />
              ) : (
                <>
                  <DatePicker
                    label={t("teamRosterDate")}
                    required
                    value={values.date}
                    onChange={(date) =>
                      set({ ...values, date, selectionMade: false, memberIds: [] })
                    }
                  />
                  {choices.isPending ? (
                    <LoadingState layout="field" />
                  ) : choices.isError ? (
                    <ErrorState error={choices.error} onRetry={choices.refetch} />
                  ) : (
                    <Select
                      searchable
                      label={t("teachingCourse")}
                      required
                      value={values.course}
                      onValueChange={(course) =>
                        set({ ...values, course, selectionMade: false, memberIds: [] })
                      }
                    >
                      <option value="">{t("chooseCourse")}</option>
                      {choices.data?.map((row) => (
                        <option
                          data-short-label={[row.group_name, row.school_year_name]
                            .filter(Boolean)
                            .join(", ")}
                          data-category={row.subject_name}
                          key={`${row.group_id}:${row.subject_id}:${row.school_year_id}`}
                          value={`${row.group_id}:${row.subject_id}:${row.school_year_id}`}
                        >
                          {row.group_name}
                          {", "}
                          {row.subject_name}
                          {", "}
                          {row.school_year_name}
                        </option>
                      ))}
                    </Select>
                  )}
                  {preview.isFetching ? (
                    <LoadingState />
                  ) : preview.isError ? (
                    <ErrorState error={preview.error} onRetry={preview.refetch} />
                  ) : (
                    preview.data && (
                      <Stack>
                        <p>
                          {t("teamStudentCount", { count: preview.data.proposed_member_count })}
                        </p>
                        <p>{t("teamRosterHint")}</p>
                        {(preview.data.pending_activation_count > 0 ||
                          preview.data.without_account_count > 0) && (
                          <p className="communication-note">
                            {t("teamUnavailableAccounts", {
                              pending: preview.data.pending_activation_count,
                              missing: preview.data.without_account_count,
                            })}
                          </p>
                        )}
                        <PeoplePicker
                          people={available.map((person) => ({
                            id: person.user_id,
                            name: person.name,
                            handle: person.handle,
                            avatar: person.avatar_url,
                          }))}
                          value={teachingMembers}
                          limit={memberLimit}
                          onChange={(memberIds) =>
                            set({ ...values, selectionMade: true, memberIds })
                          }
                        />
                      </Stack>
                    )
                  )}
                </>
              )}
            </Stack>
          ),
        },
        {
          title: t("workspace.teamReview"),
          complete: !!values.name.trim() && membersValid,
          content: (
            <>
              <p>{t("workspace.teamCreateHint")}</p>
              <DetailList
                items={[
                  { key: "name", label: t("name"), value: values.name },
                  {
                    key: "kind",
                    label: t("teamKind"),
                    value: t(values.kind === "project" ? "projectTeam" : "teachingTeam"),
                  },
                  {
                    key: "owner",
                    label: t("teamOwner"),
                    value: user?.display_name || user?.username || t("unknownPerson"),
                  },
                  {
                    key: "members",
                    label: t("workspace.additionalMembers"),
                    value:
                      values.kind === "project" ? values.memberIds.length : teachingMembers.length,
                  },
                  ...(values.kind === "teaching" && course
                    ? [
                        {
                          key: "course",
                          label: t("teachingCourse"),
                          value: `${course.group_name}, ${course.subject_name}, ${course.school_year_name}`,
                        },
                      ]
                    : []),
                ]}
              />
            </>
          ),
        },
      ]}
    />
  );
}

export function ChannelForm({
  teamId,
  onClose,
  onCreated,
}: {
  teamId: string;
  onClose: () => void;
  onCreated: (channel: ChannelRead, configure: boolean) => void;
}) {
  const { t } = useTranslation("communication");
  const teams = useTeams();
  const team = teams.data?.find((row) => row.id === teamId);
  const actions = useTeamActions();
  const [name, setName] = useState("");
  const [configure, setConfigure] = useState(false);
  const [mode, setMode] = useState<NonNullable<ChannelCreate["mode"]>>("discussion");
  const [selected, select] = useState<string[]>([]);
  const isPrivate = mode === "private";
  const members = useTeamMembers(teamId, isPrivate && !!team?.can_manage && !team.archived_at);
  const options = (members.data ?? [])
    .filter((person) => person.role !== "owner")
    .map((person) => ({
      id: person.user_id,
      name: person.name,
      handle: person.handle,
      avatar: person.avatar_url,
    }));
  const memberIds = isPrivate ? selected : [];
  if (teams.isPending || teams.error || !team?.can_manage || team.archived_at)
    return (
      <Dialog showCancel open title={t("createChannel")} onClose={onClose}>
        {teams.isPending || (!team && teams.isFetching) ? (
          <LoadingState layout="detail" />
        ) : teams.error ? (
          <ErrorState error={teams.error} onRetry={() => teams.refetch()} />
        ) : (
          <EmptyState title={t("workspace.channelUnavailable")} />
        )}
      </Dialog>
    );
  return (
    <CommandForm
      feedback="created"
      recoverable
      title={t("createChannel")}
      values={{ name, mode, memberIds, configure }}
      onClose={onClose}
      submitLabel={t("createChannel")}
      disabled={!name.trim() || (isPrivate && (!members.isSuccess || members.isFetching))}
      onSubmit={() => actions.channel(team.id, { name: name.trim(), mode, member_ids: memberIds })}
      onSaved={(result) => onCreated(result as ChannelRead, configure)}
    >
      <strong>{team.name}</strong>
      <Input
        label={t("channelName")}
        required
        maxLength={zChannelCreate.shape.name.maxLength ?? undefined}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <ChoiceGroup<NonNullable<ChannelCreate["mode"]>>
        label={t("channelMode")}
        showLabel
        layout="methods"
        value={mode}
        onChange={setMode}
        options={[
          {
            value: "discussion",
            icon: <MessagesSquare size={20} aria-hidden="true" />,
            label: t("channelDiscussion"),
            description: t("teamChannelDefault"),
          },
          {
            value: "announcement",
            icon: <Megaphone size={20} aria-hidden="true" />,
            label: t("channelAnnouncement"),
            description: t("channelAnnouncementHint"),
          },
          {
            value: "private",
            icon: <LockKeyhole size={20} aria-hidden="true" />,
            label: t("channelPrivate"),
            description: t("channelPrivateHint"),
          },
        ]}
      />
      {isPrivate &&
        (members.isError ? (
          <ErrorState error={members.error} onRetry={() => members.refetch()} />
        ) : members.isPending ? (
          <LoadingState layout="inline" />
        ) : options.length > 0 ? (
          <PeoplePicker
            people={options}
            value={selected}
            onChange={select}
            limit={memberLimits.channel}
          />
        ) : (
          <p>{t("teamNoOthers")}</p>
        ))}
      <Checkbox
        label={t("teamConfigureChannel")}
        checked={configure}
        onChange={(event) => setConfigure(event.target.checked)}
      />
    </CommandForm>
  );
}
