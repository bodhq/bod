import { LoadingState } from "../feedback/LoadingState";
import { Skeleton } from "../feedback/Skeleton";
import { ModuleLayout, Page } from "./Page";
import { Panel, PanelHeader } from "./Panel";
import { RecordRow } from "./RecordRow";

export function ListWorkspaceLoading({ title }: { title: string }) {
  return (
    <ModuleLayout title={title}>
      <Panel>
        <PanelHeader title={title} />
        <LoadingState layout="list" />
      </Panel>
    </ModuleLayout>
  );
}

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
