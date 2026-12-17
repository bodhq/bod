import type { FrontendModule } from "@bod/core";

import { FormReferenceChoice } from "./connections/components/FormReferenceChoice";
import { EnrollmentFormImpact } from "./enrollment/components/EnrollmentFormImpact";
import { definition } from "./module";
import "./styles.css";
import { FormsView } from "./workspace/views/FormsView";
export default {
  ...definition,
  extensions: {
    "records.source-choice.form_versions": FormReferenceChoice,
    "school.enrollment-impact.forms": EnrollmentFormImpact,
    "records.link.form_versions": (id: string) => `/app/forms?form=${encodeURIComponent(id)}`,
  },
  pages: [{ path: "/app/forms", component: FormsView }],
} satisfies FrontendModule;
