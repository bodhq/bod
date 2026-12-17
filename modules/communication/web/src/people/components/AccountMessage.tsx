import type { AccountMessageProps } from "@bod/core";

import { Button, ErrorState, useAuthUser, usePermissions, useTranslation } from "@bod/core";
import { MessageSquare } from "lucide-react";

import { useDirectFromAccount } from "../hooks/useDirectConversation";

export function AccountMessage({ userId, name, onNavigate }: AccountMessageProps) {
  const user = useAuthUser();
  const can = usePermissions();
  const { t } = useTranslation("communication");
  const direct = useDirectFromAccount();
  if (!user || user.id === userId || !can("communication.use")) return null;
  return (
    <>
      <Button
        isLoading={direct.pending}
        onClick={() => void direct.open({ id: userId, name }, onNavigate)}
      >
        <MessageSquare size={18} aria-hidden="true" />
        {t("people.message")}
      </Button>
      {direct.error != null && <ErrorState error={direct.error} />}
    </>
  );
}
