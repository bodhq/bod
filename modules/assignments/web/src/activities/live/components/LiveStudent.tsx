import { CommandForm, LoadingState, Panel, useTranslation } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { activityQueries, useActivityActions } from "../../api";
import { LiveFailure } from "./LiveFailure";
import { JoinVisual } from "./Orbit";
import { Projection } from "./Projection";

export function LiveStudent({
  id,
  joined,
  onJoined,
  onClose,
}: {
  id: string;
  joined: boolean;
  onJoined: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  const actions = useActivityActions();
  const query = useQuery(activityQueries.live(id, joined));

  if (!joined)
    return (
      <div className="live-join">
        <JoinVisual />
        <CommandForm
          recoverable
          title={t("game.join")}
          values={id}
          onClose={onClose}
          submitLabel={t("activity.join")}
          onSubmit={() => actions.join(id)}
          onSaved={onJoined}
        >
          <p>{t("activity.joinLinkHint")}</p>
        </CommandForm>
      </div>
    );
  if (query.isPending)
    return (
      <Panel>
        <LoadingState />
      </Panel>
    );
  if (query.error)
    return <LiveFailure error={query.error} onRetry={() => query.refetch()} onClose={onClose} />;
  return <Projection student={query.data} onClose={onClose} />;
}
