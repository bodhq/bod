import type { ResourceDefinition } from "../types";

import { LoadingState } from "../../ui/feedback/LoadingState";
import { Panel } from "../../ui/layout/Panel";
import { resourceColumns } from "../columns";
import { ResourceCanvas } from "./ResourceCanvas";
import { ResourceHeader } from "./ResourceHeader";

// pri prvnim nacteni zdroje, pri obnove ponech dosavadni zaznamy.
export function ResourceLoading({ resource }: { resource: ResourceDefinition }) {
  return (
    <Panel padded={false} className="record-workspace">
      <ResourceHeader resource={resource} />
      <LoadingState
        placeholder={
          <ResourceCanvas
            resource={resource}
            rows={[]}
            columns={resourceColumns(resource)}
            format={() => ""}
            actions={() => null}
            pending
          />
        }
      />
    </Panel>
  );
}
