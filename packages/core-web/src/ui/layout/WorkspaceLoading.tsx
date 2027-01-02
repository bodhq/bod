import { LoadingState } from "../feedback/LoadingState";
import { Skeleton } from "../feedback/Skeleton";
import { ModuleLayout, Page } from "./Page";
import { Panel, PanelHeader } from "./Panel";

// pro prvni nacteni seznamu, pri obnove zachovej data.
export function ListWorkspaceLoading({ title }: { title: string }) {
  return (
    <ModuleLayout title={title}>
      <Panel>
        <PanelHeader variant="page" description={<Skeleton variant="value" />} title={title} />
        <LoadingState layout="list" />
      </Panel>
    </ModuleLayout>
  );
}

// kratky neutralni ram pred nactenim deklarace konkretni stranky
// pro prvni nacteni cele agendy, pro cast obsahu pouzij Skeleton.
export function WorkspaceLoading() {
  return (
    <Page>
      <LoadingState
        placeholder={
          <>
            <Skeleton variant="control" />
            <Skeleton variant="block" />
          </>
        }
      />
    </Page>
  );
}
