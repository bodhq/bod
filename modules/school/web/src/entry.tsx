import type { FrontendModule } from "@bod/core";

import { AccountActions } from "./families/components/AccountActions";
import { definition } from "./module";
import "./styles.css";
import { schoolRole } from "./workspace/roles";
import { SchoolView } from "./workspace/views/SchoolView";

export default {
  ...definition,
  pages: [{ path: "/app/school", component: SchoolView }],
  audience: schoolRole,
  extensions: { "access.account-actions": AccountActions },
} satisfies FrontendModule;
