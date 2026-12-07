import type { FrontendModule } from "@bod/core";

import { AccountActions } from "./components/AccountActions";
import { definition } from "./module";
import { schoolRole } from "./roles";
import "./styles.css";
import { SchoolView } from "./views/SchoolView";

export default {
  ...definition,
  pages: [{ path: "/app/school", component: SchoolView }],
  audience: schoolRole,
  extensions: { "access.account-actions": AccountActions },
} satisfies FrontendModule;
