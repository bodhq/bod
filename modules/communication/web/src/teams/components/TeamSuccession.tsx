import {
  Button,
  ChoicePicker,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Stack,
  useCommandSender,
  usePermissions,
  useRecordOptions,
  useTranslation,
} from "@bod/core";
import { UserRoundCog } from "lucide-react";
import { useState } from "react";

import { useOwnershipImpact } from "../api";

export function TeamSuccession() {
  const can = usePermissions();
  const { t } = useTranslation("communication");
  const [show, setShow] = useState(false);
  if (!can("communication.manage") || !can("users.manage")) return null;
  return (
    <>
      <NavigationButton
        title={t("succession")}
        aria-label={t("succession")}
        onClick={() => setShow(true)}
      >
        <UserRoundCog size={18} />
      </NavigationButton>
      {show && (
        <Dialog open title={t("succession")} onClose={() => setShow(false)}>
          <OwnerSelection />
        </Dialog>
      )}
    </>
  );
}

function OwnerSelection() {
  const { t } = useTranslation("communication");
  const users = useRecordOptions("users");
  const [owner, setOwner] = useState("");
  const impact = useOwnershipImpact(owner);
  const options = users.rows.map((row) => ({ value: String(row.id), label: String(row.username) }));
  if (users.isPending) return <LoadingState layout="list" />;
  if (users.isError) return <ErrorState error={users.error} onRetry={users.refetch} />;
  return (
    <Stack>
      <ChoicePicker
        label={t("departing")}
        options={options}
        value={[owner]}
        onChange={([id]) => setOwner(id ?? "")}
      />
      {owner &&
        (impact.isPending ? (
          <LoadingState layout="list" />
        ) : impact.isError ? (
          <ErrorState error={impact.error} onRetry={impact.refetch} />
        ) : !impact.data.length ? (
          <EmptyState title={t("coveredTeams")} />
        ) : (
          impact.data.map((team) => (
            <Transfer
              key={owner + team.team_id + team.revision}
              team={team}
              owner={owner}
              options={options.filter((item) => team.candidates.includes(item.value))}
            />
          ))
        ))}
    </Stack>
  );
}

function Transfer({
  team,
  owner,
  options,
}: {
  team: import("@bod/api-client").OwnershipImpact;
  owner: string;
  options: { label: string; value: string }[];
}) {
  const { t } = useTranslation("communication");
  const [target, setTarget] = useState("");
  const { send, command } = useCommandSender("communication");
  const candidate = options.find((item) => item.value === target);
  return (
    <Stack>
      <strong>{team.name}</strong>
      {!options.length ? (
        <p>{t("noSuccessor")}</p>
      ) : (
        <>
          <ChoicePicker
            label={t("nextOwner")}
            value={[target]}
            options={options}
            onChange={([id]) => setTarget(id ?? "")}
          />
          {candidate && (
            <Button
              isLoading={command.isPending}
              disabled={command.isSuccess}
              onClick={() =>
                void send(`/api/v1/communication/teams/${team.team_id}/succession/${owner}`, {
                  expected_revision: team.revision,
                  user_id: target,
                  operation: "transfer",
                  history_access: "since_join",
                }).catch(() => {})
              }
            >
              {t("transferTo", { name: candidate.label })}
            </Button>
          )}
          {command.isError && <ErrorState error={command.error} />}
        </>
      )}
    </Stack>
  );
}
