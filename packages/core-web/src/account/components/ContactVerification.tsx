import { zTokenInput } from "@bod/api-client/zod.gen";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { identityApi } from "../../auth/identity-api";
import { refreshAuthUser } from "../../auth/session";
import { useAuthUser } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { requireValue } from "../../records/require-value";
import { Button } from "../../ui/actions/Button";
import { FormFeedback } from "../../ui/forms/FormFeedback";
import { Input } from "../../ui/forms/Input";
import { Stack } from "../../ui/layout/Flow";
import { Section } from "../../ui/layout/Page";

export function ContactVerification() {
  const { t } = useTranslation();
  const user = useAuthUser();
  const client = useQueryClient();
  const [token, setToken] = useState("");
  const feedbackId = useId();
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
        <Stack>
          <p>{user.email}</p>
          <div className="page-actions">
            <Button
              variant="secondary"
              disabled={verify.isPending}
              isLoading={send.isPending}
              onClick={() => {
                verify.reset();
                send.mutate();
              }}
            >
              {t("identity.sendVerification")}
            </Button>
          </div>
          <FormFeedback
            id={feedbackId}
            status={send.isSuccess && !verify.isPending ? t("identity.requestAccepted") : undefined}
            error={verify.error ?? send.error}
          />
          <form
            className="ui-stack"
            onSubmit={(event) => {
              event.preventDefault();
              if (token.trim().length >= 50 && !verify.isPending) verify.mutate();
            }}
          >
            <Input
              label={t("identity.token")}
              aria-describedby={feedbackId}
              value={token}
              autoComplete="one-time-code"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={requireValue(zTokenInput.shape.token.maxLength)}
              required
              disabled={verify.isPending}
              onChange={(event) => {
                if (verify.isError) verify.reset();
                setToken(event.target.value);
              }}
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
        </Stack>
      )}
    </Section>
  );
}
