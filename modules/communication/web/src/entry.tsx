import { type FrontendModule, modulePage } from "@bod/core";

import { auditTitles } from "./i18n/audit";
import { definition } from "./module";
import { AccountMessage } from "./people/components/AccountMessage";
import { ShareRecord } from "./references/components/ShareRecord";
import "./styles.css";
import { ChannelChoice, ChannelLink } from "./teams/components/ChannelChoice";
export default {
  ...definition,
  extensionVersion: 1,
  extensions: {
    "access.audit-titles": auditTitles,
    "account.direct-message": AccountMessage,
    "records.share": ShareRecord,
    "records.channel-choice": ChannelChoice,
    "records.channel-link": ChannelLink,
  },
  pages: [
    modulePage(
      definition,
      async () => (await import("./workspace/views/CommunicationView")).CommunicationView,
    ),
  ],
} satisfies FrontendModule;
