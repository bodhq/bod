import { type FrontendModule, modulePage } from "@bod/core";

import { FormReferenceChoice } from "./connections/components/FormReferenceChoice";
import { EnrollmentFormImpact } from "./enrollment/components/EnrollmentFormImpact";
import { definition } from "./module";
import "./styles.css";
export default {
  ...definition,
  extensionVersion: 1,
  extensions: {
    "records.source-choice.form_versions": FormReferenceChoice,
    "school.enrollment-impact.forms": EnrollmentFormImpact,
    "records.link.form_versions": (id: string) => `/app/forms?form=${encodeURIComponent(id)}`,
  },
  pages: [
    modulePage(definition, async () => (await import("./workspace/views/FormsView")).FormsView),
  ],
} satisfies FrontendModule;
