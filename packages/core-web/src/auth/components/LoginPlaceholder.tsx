import type { useLoginMethods } from "../hooks/useLoginMethods";

import { useId } from "react";
import { useLocation } from "react-router";

import { useTranslation } from "../../i18n/runtime";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { Field } from "../../ui/forms/Field";
import { FormFeedback } from "../../ui/forms/FormFeedback";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { initialLoginStep } from "../hooks/useAlternativeLogin";
import { passwordMessages, usernameMessages } from "../validations";
import { AuthStep } from "./AuthForm";

// pri kontrole relace rezervuj skutecne radky bez zadavacich poli a automatickeho vyplneni.
export function LoginPlaceholder({ methods }: { methods: ReturnType<typeof useLoginMethods> }) {
  const { t } = useTranslation();
  const id = useId();
  const { hash, search } = useLocation();
  const step = initialLoginStep(hash, search);
  if (step !== "password") {
    const hints = {
      school: "methods.schoolHint",
      link: "methods.linkHint",
      restart: "methods.retry",
    } as const;
    return (
      <LoadingState
        placeholder={
          <AuthStep alternatives={<Skeleton grouped variant="control" />}>
            <div className="login-form" data-skeleton-group="">
              <FormFeedback hint={t(hints[step])} />
              {step !== "restart" && (
                <div className="login-fields">
                  <Skeleton grouped variant="control" />
                </div>
              )}
            </div>
          </AuthStep>
        }
      />
    );
  }
  const expired = new URLSearchParams(search).get("error") === "unauthorized";
  return (
    <LoadingState
      placeholder={
        <AuthStep
          stackAlternatives
          alternatives={
            <>
              {(methods.available || methods.loading) && <Skeleton grouped variant="control" />}
              <Skeleton grouped variant="control" />
            </>
          }
        >
          <div className="login-form" data-skeleton-group="">
            <FormFeedback hint={t(expired ? "auth.expired" : "auth.description")} />
            <div className="login-fields">
              <div className="login-credentials">
                <Field
                  reserveErrors={Object.values(usernameMessages())}
                  id={id}
                  label={t("auth.username")}
                >
                  <Skeleton grouped variant="control" />
                </Field>
                <Field
                  reserveErrors={Object.values(passwordMessages())}
                  id={`${id}-password`}
                  label={t("auth.password")}
                  labelAction={
                    <NavigationButton size="default" className="invisible" disabled>
                      {t("identity.forgot")}
                    </NavigationButton>
                  }
                >
                  <Skeleton grouped variant="control" />
                </Field>
              </div>
              <Skeleton grouped variant="control" />
              {(methods.passkey || methods.loadingPasskey) && (
                <div className="login-alternative">
                  <Skeleton grouped variant="control" />
                </div>
              )}
            </div>
          </div>
        </AuthStep>
      }
    />
  );
}
