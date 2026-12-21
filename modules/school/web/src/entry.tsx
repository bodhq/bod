import { type FrontendModule, modulePage } from "@bod/core";
import { type ComponentProps, lazy } from "react";

import { AccountActions } from "./families/components/AccountActions";
import { definition } from "./module";
import "./styles.css";
import { schoolRole } from "./workspace/roles";

const ImportProfiles = lazy(() => import("./student-import/views/ImportProfiles"));

export default {
  ...definition,
  pages: [
    modulePage(definition, async () => (await import("./workspace/views/SchoolView")).SchoolView),
  ],
  audience: schoolRole,
  extensionVersion: 1,
  extensions: {
    "access.account-actions": AccountActions,
    "system.import-profiles": (props: ComponentProps<typeof ImportProfiles>) => (
      <ImportProfiles {...props} />
    ),
  },
} satisfies FrontendModule;
