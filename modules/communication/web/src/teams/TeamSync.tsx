import type { TeamRead } from "@bod/api-client";

import {
  Button,
  Checkbox,
  DatePicker,
  DetailList,
  Dialog,
  ErrorState,
  LoadingState,
  today,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { teamApi, useTeamActions } from "./api";

export function TeamSync({ team, onClose }: { team: TeamRead; onClose: () => void }) {
  const { t } = useTranslation("communication");
  const [date, setDate] = useState(today());
  const [confirmed, setConfirmed] = useState(false);
  const preview = useQuery({
    queryKey: ["communication", "team-sync-preview", team.id, date],
    queryFn: ({ signal }) => teamApi.syncPreview(team.id, date, signal),
    enabled: !!date,
  });
  const actions = useTeamActions();
  const data = preview.data;
  return (
    <Dialog
      open
      title={t("syncTeam")}
      description={team.name}
      busy={actions.isPending}
      onClose={onClose}
      showCancel
    >
      <div className="ui-stack">
        <DatePicker
          label={t("teamRosterDate")}
          value={date}
          required
          onChange={(value) => {
            setDate(value);
            setConfirmed(false);
          }}
        />
        {preview.isPending ? (
          <LoadingState />
        ) : preview.isError ? (
          <ErrorState
            error={preview.error}
            onRetry={() => {
              setConfirmed(false);
              void preview.refetch();
            }}
          />
        ) : (
          data && (
            <>
              <DetailList
                items={[
                  { key: "add", label: t("syncAdd"), value: data.add_user_ids.length },
                  { key: "remove", label: t("syncRemove"), value: data.remove_user_ids.length },
                  {
                    key: "preserved",
                    label: t("syncPreserved"),
                    value: data.preserved_manual_user_ids.length,
                  },
                ]}
              />
              <p>{t("syncTeamHint")}</p>
              {data.legacy_member_candidates.length > 0 && (
                <p>{t("syncLegacyHint", { count: data.legacy_member_candidates.length })}</p>
              )}
              <Checkbox
                label={t("syncConfirm")}
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              <div className="page-actions">
                <Button
                  disabled={!date || !data.can_apply || !confirmed || preview.isFetching}
                  isLoading={actions.isPending}
                  onClick={() => {
                    void actions
                      .sync(team.id, {
                        on_date: date,
                        expected_preview_revision: data.preview_revision,
                        history_access: "all",
                      })
                      .then(onClose)
                      .catch(() => {
                        setConfirmed(false);
                      });
                  }}
                >
                  {t("syncTeam")}
                </Button>
              </div>
            </>
          )
        )}
        {actions.isError && <ErrorState error={actions.error} />}
      </div>
    </Dialog>
  );
}
