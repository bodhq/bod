import { type FrontendModule, modulePage } from "@bod/core";

import { AccountActions } from "./families/components/AccountActions";
import { definition } from "./module";
import "./styles.css";
import { schoolRole } from "./workspace/roles";

export default {
  ...definition,
  pages: [
    modulePage(definition, async () => (await import("./workspace/views/SchoolView")).SchoolView),
  ],
  audience: schoolRole,
  extensionVersion: 1,
  extensions: { "access.account-actions": AccountActions },
} satisfies FrontendModule;
