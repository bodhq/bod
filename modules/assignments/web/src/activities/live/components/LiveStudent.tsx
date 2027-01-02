import { LoadingState, Panel } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { activityQueries } from "../../api";
import { LiveFailure } from "./LiveFailure";
import { Projection } from "./Projection";

export function LiveStudent({ id, onClose }: { id: string; onClose: () => void }) {
  const query = useQuery(activityQueries.live(id, true));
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
