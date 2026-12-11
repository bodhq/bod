import { ResourceLoading } from "@bod/core";

import { SchoolWorkspace } from "./SchoolWorkspace";

export function SchoolLoadingView() {
  return <SchoolWorkspace renderResource={(resource) => <ResourceLoading resource={resource} />} />;
}
