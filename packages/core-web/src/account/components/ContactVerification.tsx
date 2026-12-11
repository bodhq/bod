import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { identityApi } from "../../auth/identity-api";
import { refreshAuthUser } from "../../auth/session";
import { useAuthUser } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { Input } from "../../ui/forms/Input";
import { Section } from "../../ui/layout/Page";

export function ContactVerification() {
  const { t } = useTranslation();
  const user = useAuthUser();
  const client = useQueryClient();
  const [token, setToken] = useState("");
  const send = useMutation({ mutationFn: identityApi.requestContact, retry: false, gcTime: 0 });
  const verify = useMutation({
    mutationFn: () => identityApi.verifyContact(token.trim()),
    retry: false,
    gcTime: 0,
    onSuccess: async () => {
      setToken("");
      await refreshAuthUser(client);
    },
  });
  return (
    <Section title={t("identity.verifyEmail")}>
      {user?.email_verified_at ? (
        <p>{t("identity.emailVerified")}</p>
      ) : !user?.email ? (
        <p>{t("identity.noEmail")}</p>
      ) : (
        <div className="ui-stack">
          <p>{user.email}</p>
          <div className="page-actions">
            <Button
              variant="secondary"
              disabled={verify.isPending}
              isLoading={send.isPending}
              onClick={() => send.mutate()}
            >
              {t("identity.sendVerification")}
            </Button>
          </div>
          {send.isSuccess && <p role="status">{t("identity.requestAccepted")}</p>}
          <form
            className="ui-stack"
            onSubmit={(event) => {
              event.preventDefault();
              if (token.trim().length >= 50 && !verify.isPending) verify.mutate();
            }}
          >
            <Input
              label={t("identity.token")}
              value={token}
              autoComplete="one-time-code"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={200}
              required
              disabled={verify.isPending}
              onChange={(event) => setToken(event.target.value)}
            />
            <div className="page-actions">
              <Button
                type="submit"
                disabled={token.trim().length < 50 || send.isPending}
                isLoading={verify.isPending}
              >
                {t("identity.confirmEmail")}
              </Button>
            </div>
          </form>
          {(send.error != null || verify.error != null) && (
            <ErrorState error={send.error ?? verify.error} />
          )}
        </div>
      )}
    </Section>
  );
}
