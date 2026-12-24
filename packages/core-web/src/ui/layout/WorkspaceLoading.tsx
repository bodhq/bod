import { LoadingState } from "../feedback/LoadingState";
import { ModuleLayout, Page } from "./Page";
import { Panel, PanelHeader } from "./Panel";

// pro prvni nacteni seznamu, pri obnove zachovej data.
export function ListWorkspaceLoading({ title }: { title: string }) {
  return (
    <ModuleLayout title={title}>
      <Panel>
        <PanelHeader variant="page" title={title} />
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
      <LoadingState />
    </Page>
  );
}
