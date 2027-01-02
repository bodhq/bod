import type { ChannelMemberCapabilities, ChannelRead, TeamMemberRead } from "@bod/api-client";

import {
  Button,
  ChoiceGroup,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  PanelToolbar,
  Stack,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { Eye, EyeOff, MessagesSquare } from "lucide-react";
import { useRef, useState } from "react";

import { AccessReview } from "../../people/components/AccessReview";
import { PeoplePicker } from "../../people/components/PeoplePicker";
import { useAccessBatch } from "../../people/hooks/useAccessBatch";
import { teamApi, useTeamMembers } from "../api";

type PermissionChange = "keep" | "allow" | "deny";

export function ChannelPermissions({
  channel,
  teamName,
}: {
  channel: ChannelRead;
  teamName: string;
}) {
  const permissions = useQuery({
    queryKey: ["communication", "channel-permissions", channel.id],
    queryFn: ({ signal }) => teamApi.permissions(channel.team_id, channel.id, signal),
    enabled: !!channel.can_manage,
  });
  const members = useTeamMembers(channel.team_id, !!channel.can_manage);
  if (!channel.can_manage) return null;
  if (permissions.isError || members.isError)
    return (
      <ErrorState
        error={permissions.error ?? members.error}
        onRetry={() => Promise.all([permissions.refetch(), members.refetch()])}
      />
    );
  if (permissions.isPending || members.isPending) return <LoadingState />;
  return (
    <AccessEditor
      key={channel.id}
      teamName={teamName}
      channel={channel}
      rows={permissions.data}
      members={members.data}
    />
  );
}

function access(row: ChannelMemberCapabilities) {
  return !row.can_read ? "hidden" : row.can_write ? "write" : "read";
}

function AccessEditor({
  teamName,
  channel,
  rows,
  members,
}: {
  channel: ChannelRead;
  teamName: string;
  rows: ChannelMemberCapabilities[];
  members: TeamMemberRead[];
}) {
  const { t } = useTranslation("communication");
  const settings = useRef<HTMLDivElement>(null);
  const [picker, setPicker] = useState({ id: 0, selectedOnly: false });
  const [selected, setSelected] = useState<string[]>([]);
  const [mode, setMode] = useState<"write" | "read" | "hidden" | "">("");
  const [pins, setPins] = useState<PermissionChange>("keep");
  const [moderation, setModeration] = useState<PermissionChange>("keep");
  const names = new Map(members.map((person) => [person.user_id, person.name]));
  const editable = rows.filter((row) => row.role !== "owner" && names.has(row.user_id));
  const levels = {
    read: t("teamRead"),
    write: t("teamWrite"),
    hidden: t("teamHidden"),
    pins: t("permissionPin"),
    moderate: t("permissionModerate"),
  };
  const counts = { read: 0, write: 0, hidden: 0, pins: 0, moderate: 0 };
  const people = editable.map((row) => {
    const level = access(row);
    const tags: (keyof typeof levels)[] = [level];
    if (row.can_pin) tags.push("pins");
    if (row.can_moderate) tags.push("moderate");
    for (const tag of tags) counts[tag]++;
    return {
      id: row.user_id,
      name: names.get(row.user_id) ?? t("unknownPerson"),
      detail: tags.map((tag) => levels[tag]).join(", "),
      tags,
    };
  });
  const chosen = new Set(selected);
  const targets = editable.filter((row) => chosen.has(row.user_id));
  const changes = targets.flatMap((row) => {
    const read = mode ? mode !== "hidden" : row.can_read;
    const write = read && (mode ? mode === "write" : row.can_write);
    const pin = read && (pins === "keep" ? row.can_pin : pins === "allow");
    const moderate = read && (moderation === "keep" ? row.can_moderate : moderation === "allow");
    if (
      row.can_read === read &&
      row.can_write === write &&
      row.can_pin === pin &&
      row.can_moderate === moderate
    )
      return [];
    return [
      {
        user_id: row.user_id,
        can_read: read,
        can_write: write,
        can_moderate: moderate,
        can_pin: pin,
        ...(!row.can_read && read ? { history_access: "since_join" as const } : {}),
      },
    ];
  });
  const batch = useAccessBatch({
    target: "channels",
    teamId: channel.team_id,
    id: channel.id,
    rules: changes,
  });
  const busy = batch.pending;
  const audience = editable.filter((row) => row.can_read && !row.can_moderate && !row.can_pin);
  function preset(level: "read" | "write") {
    setPicker((current) => ({ id: current.id + 1, selectedOnly: true }));
    choose(audience.map((row) => row.user_id));
    setPins("keep");
    setModeration("keep");
    setMode(level);
    requestAnimationFrame(() => settings.current?.scrollIntoView({ block: "nearest" }));
  }
  const choose = (ids: string[]) => {
    batch.reset();
    setSelected(ids);
  };
  return (
    <Panel surface="plain" padded={false} className="ui-stack">
      <PanelHeader
        variant="page"
        title={[teamName, channel.name].join(" / ")}
        description={[channel.description, t("teamOwnerFixed")].filter(Boolean).join(" ")}
      />
      <PanelToolbar>
        {audience.length > 0 && (
          <>
            {audience.some((row) => row.can_write) && (
              <Button variant="secondary" disabled={busy} onClick={() => preset("read")}>
                {t("teamAnnounceOnly")}
              </Button>
            )}
            {audience.some((row) => !row.can_write) && (
              <Button variant="secondary" disabled={busy} onClick={() => preset("write")}>
                {t("teamDiscussion")}
              </Button>
            )}
          </>
        )}
      </PanelToolbar>
      {audience.length > 0 && people.length !== audience.length && (
        <small className="communication-note">{t("teamPresetHint")}</small>
      )}
      {!people.length ? (
        <EmptyState title={t("teamNoOthers")} />
      ) : (
        <div className="communication-access">
          <PeoplePicker
            key={picker.id}
            initialScope={picker.selectedOnly ? "selected" : ""}
            people={people}
            value={selected}
            disabled={busy}
            onChange={choose}
            filters={Object.entries(levels)
              .filter(([id]) => counts[id as keyof typeof counts] > 0)
              .map(([id, label]) => ({
                id,
                label: t("teamCountLabel", { label, count: counts[id as keyof typeof counts] }),
              }))}
          />
          <div ref={settings} className="ui-stack communication-access-settings">
            <ChoiceGroup
              label={t("teamChangeAccess")}
              showLabel
              layout="grid"
              value={mode}
              disabled={busy}
              onChange={(next) => {
                setMode(next);
                if (next === "hidden") {
                  setPins("keep");
                  setModeration("keep");
                }
                batch.reset();
              }}
              options={[
                { value: "", label: t("teamUnchanged") },
                { value: "write", label: t("teamWrite"), icon: <MessagesSquare size={18} /> },
                { value: "read", label: t("teamRead"), icon: <Eye size={18} /> },
                { value: "hidden", label: t("teamHidden"), icon: <EyeOff size={18} /> },
              ]}
            />
            {mode !== "hidden" &&
              [
                { label: t("permissionPin"), value: pins, set: setPins },
                { label: t("permissionModerate"), value: moderation, set: setModeration },
              ].map((item) => (
                <ChoiceGroup<PermissionChange>
                  key={item.label}
                  label={item.label}
                  showLabel
                  value={item.value}
                  disabled={busy}
                  onChange={(next) => {
                    item.set(next);
                    batch.reset();
                  }}
                  options={[
                    { value: "keep", label: t("teamUnchanged") },
                    { value: "allow", label: t("teamAllow") },
                    { value: "deny", label: t("teamDeny") },
                  ]}
                />
              ))}
            <Stack spacing="compact">
              <strong aria-live="polite">
                {!targets.length
                  ? t("teamPickMembers")
                  : !mode && pins === "keep" && moderation === "keep"
                    ? t("teamPickAccess")
                    : changes.length
                      ? t("teamWillChange", { count: changes.length, selected: targets.length })
                      : t("teamNoChanges")}
              </strong>
              {!mode &&
                (pins === "allow" || moderation === "allow") &&
                targets.some((row) => !row.can_read) && (
                  <small className="communication-note">{t("teamPinsNeedRead")}</small>
                )}
              <small className="communication-note">{t("teamAccessSnapshot")}</small>
              <AccessReview batch={batch} />
              <div className="page-actions">
                <Button
                  tone={mode === "hidden" ? "danger" : undefined}
                  disabled={!batch.ready}
                  isLoading={busy || batch.checking}
                  onClick={async () => {
                    try {
                      await batch.save();
                      setSelected([]);
                      setPicker((current) => ({ id: current.id + 1, selectedOnly: false }));
                      setMode("");
                      setPins("keep");
                      setModeration("keep");
                    } catch {
                      // zachovame rozpracovana prava pro novy nahled
                    }
                  }}
                >
                  {changes.length ? t("teamApply", { count: changes.length }) : t("teamSubmit")}
                </Button>
              </div>
            </Stack>
          </div>
        </div>
      )}
    </Panel>
  );
}
