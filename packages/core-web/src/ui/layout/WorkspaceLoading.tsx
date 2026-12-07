import { Skeleton } from "../feedback/Skeleton";
import { Page } from "./Page";
import { Panel, PanelHeader } from "./Panel";
import { RecordRow } from "./RecordRow";

// kratky neutralni ram pred nactenim deklarace konkretni stranky
export function WorkspaceLoading() {
  return (
    <Page>
      <div className="ui-stack" aria-hidden="true" inert>
        <Panel>
          <PanelHeader
            title={<Skeleton variant="title" />}
            description={<Skeleton />}
            actions={<Skeleton variant="control" />}
          />
        </Panel>
        <Panel>
          <ul>
            {["first", "second", "third"].map((key) => (
              <RecordRow key={key} pending />
            ))}
          </ul>
        </Panel>
      </div>
    </Page>
  );
}
