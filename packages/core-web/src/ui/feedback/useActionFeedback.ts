import { createContext, useContext } from "react";

import { useTranslation } from "../../i18n/runtime";
import { toast } from "./toast";

const messages = {
  saved: "copy.changeSaved",
  removed: "copy.recordDeleted",
  draft: "feedback.draft",
  published: "feedback.published",
  sent: "feedback.sent",
  withdrawn: "feedback.withdrawn",
  cancelled: "feedback.cancelled",
  archived: "feedback.archived",
  restored: "feedback.restored",
  revoked: "feedback.revoked",
  created: "feedback.created",
} as const;

// Vlastni potvrzeni nebo nahled pouziva false. Nikdy neodvozuj vysledek z textu tlacitka.
export type ActionFeedback = keyof typeof messages | false;

export const FeedbackScope = createContext<() => boolean>(() => true);

export function useActionFeedback() {
  const current = useContext(FeedbackScope);
  const { t } = useTranslation();
  return (result: ActionFeedback) => {
    if (result && current()) toast.success(t(messages[result]));
  };
}
