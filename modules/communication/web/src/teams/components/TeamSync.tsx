import type { TeamMemberRead, TeamSyncPreview } from "@bod/api-client";
import type { useTeamActions } from "../api";

import {
  Button,
  Checkbox,
  DatePicker,
  ErrorState,
  LoadingState,
  toast,
  today,
  useTranslation,
} from "@bod/core";
import { useRecipientDirectory } from "@bod/school";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { PeoplePicker } from "../../people/components/PeoplePicker";
import { usePeopleAccounts } from "../../people/hooks/usePeopleAccounts";
import { maxSelectedMembers } from "../../people/selection";
import { teamApi } from "../api";

interface SyncProps {
  teamId: string;
  members: TeamMemberRead[];
  actions: ReturnType<typeof useTeamActions>;
  onSaved: () => void;
}

export function TeamSync(props: SyncProps) {
  const { t } = useTranslation("communication");
  const [date, setDate] = useState(today());
  const preview = useQuery({
    queryKey: ["communication", "team-sync-preview", props.teamId, date],
    queryFn: ({ signal }) => teamApi.syncPreview(props.teamId, date, signal),
    enabled: !!date,
  });
  return (
    <div className="ui-stack">
      <DatePicker
        label={t("teamRosterDate")}
        value={date}
        required
        disabled={props.actions.isPending}
        onChange={(value) => {
          props.actions.reset();
          setDate(value);
        }}
      />
      {date &&
        (preview.isPending ? (
          <LoadingState />
        ) : preview.isError ? (
          <ErrorState error={preview.error} onRetry={preview.refetch} />
        ) : (
          <SyncChanges
            {...props}
            key={preview.data.preview_revision}
            data={preview.data}
            refreshing={preview.isFetching}
            refresh={() => void preview.refetch()}
          />
        ))}
    </div>
  );
}

function SyncChanges({
  members,
  teamId,
  actions,
  onSaved,
  data,
  refreshing,
  refresh,
}: SyncProps & { data: TeamSyncPreview; refreshing: boolean; refresh: () => void }) {
  const { t } = useTranslation("communication");
  const directory = useRecipientDirectory("communication");
  const { accounts } = usePeopleAccounts();
  const [confirmed, setConfirmed] = useState(false);
  const [adopt, setAdopt] = useState<string[]>([]);
  const names = new Map(
    (directory.allowed ? (directory.data ?? []) : []).map((row) => [row.id, row.name]),
  );
  for (const member of members) names.set(member.user_id, member.name);
  const departing = new Set(data.legacy_candidates_to_remove);
  const remove = [...data.remove_user_ids, ...adopt.filter((id) => departing.has(id))];
  const follow = adopt.filter((id) => !departing.has(id));
  const candidates = data.legacy_member_candidates.flatMap((id) => {
    const name = names.get(id);
    return name ? [{ id, name, detail: t(departing.has(id) ? "syncRemove" : "syncFollow") }] : [];
  });
  const changed = !!(remove.length || data.add_user_ids.length || adopt.length);
  const changes = [
    { label: t("syncAdd"), ids: data.add_user_ids },
    { label: t("syncRemove"), ids: remove },
    { label: t("syncFollow"), ids: follow },
  ].filter((row) => row.ids.length);
  const missing = changes.some((row) => row.ids.some((id) => !names.has(id)));
  const waiting = missing && directory.allowed && directory.isPending;
  const preserved = data.preserved_manual_user_ids.length - adopt.length;
  return (
    <div className="communication-access">
      {candidates.length > 0 && (
        <div className="ui-stack" data-compact="true">
          <strong>{t("syncAdoption")}</strong>
          <p className="communication-note">{t("syncLegacyHint")}</p>
          <PeoplePicker
            people={candidates}
            value={adopt}
            disabled={actions.isPending}
            onChange={(ids) => {
              setConfirmed(false);
              setAdopt(ids);
              actions.reset();
            }}
          />
        </div>
      )}
      <div className="ui-stack" data-compact="true">
        {waiting ? (
          <LoadingState layout="inline" />
        ) : (
          changes.map(({ label, ids }) => (
            <div className="ui-stack" data-compact="true" key={label}>
              <strong>{t("teamCountLabel", { label, count: ids.length })}</strong>
              <p className="communication-note">
                {ids
                  .map((id) =>
                    [names.get(id) ?? t("unknownPerson"), accounts.get(id)?.handle]
                      .filter(Boolean)
                      .join(" "),
                  )
                  .join(", ")}
              </p>
            </div>
          ))
        )}
        {!changed && <strong>{t("syncCurrent")}</strong>}
        {preserved > 0 && (
          <p className="communication-note">
            {t("teamCountLabel", { label: t("syncPreserved"), count: preserved })}
          </p>
        )}
        {data.inactive_student_ids.length > 0 && (
          <p>
            {t("teamCountLabel", {
              label: t("syncInactive"),
              count: data.inactive_student_ids.length,
            })}
          </p>
        )}
        {!data.can_apply || adopt.length > maxSelectedMembers ? (
          <p role="alert">{t("syncLimit")}</p>
        ) : (
          changed &&
          !waiting && (
            <>
              {missing &&
                (directory.isError ? (
                  <ErrorState error={directory.error} onRetry={directory.refetch} />
                ) : (
                  <p role="status">{t("syncUnavailable")}</p>
                ))}
              {!!data.add_user_ids.length && <p>{t("syncTeamHint")}</p>}
              <Checkbox
                label={t(data.add_user_ids.length ? "syncConfirm" : "syncConfirmMembership")}
                checked={confirmed}
                disabled={actions.isPending}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              {actions.isError && (
                <ErrorState
                  error={actions.error}
                  onRetry={() => {
                    actions.reset();
                    refresh();
                  }}
                />
              )}
              <div className="page-actions">
                <Button
                  disabled={!confirmed || refreshing}
                  isLoading={actions.isPending}
                  onClick={async () => {
                    try {
                      await actions.sync(teamId, {
                        on_date: data.on_date,
                        expected_preview_revision: data.preview_revision,
                        history_access: "all",
                        adopt_user_ids: adopt,
                      });
                      toast.success(t("syncSaved"));
                      onSaved();
                    } catch {
                      setConfirmed(false);
                    }
                  }}
                >
                  {t("syncTeam")}
                </Button>
              </div>
            </>
          )
        )}
      </div>
    </div>
  );
}
