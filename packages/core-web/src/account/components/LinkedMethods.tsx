import { Fingerprint } from "lucide-react";
import { useId } from "react";

import { VerificationFields } from "../../auth/components/VerificationFields";
import { useTranslation } from "../../i18n/runtime";
import { DateText } from "../../time/components/DateText";
import { Button } from "../../ui/actions/Button";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { SaveStatus } from "../../ui/feedback/SaveStatus";
import { FormActions } from "../../ui/forms/FormActions";
import { Input } from "../../ui/forms/Input";
import { Section } from "../../ui/layout/Page";
import { SettingRow, SettingsList } from "../../ui/layout/Settings";
import { Dialog } from "../../ui/overlays/Dialog";
import { useLinkedMethods } from "../hooks/useLinkedMethods";

export function LinkedMethods({ mfa }: { mfa: boolean }) {
  const { t } = useTranslation();
  const form = useId();
  const model = useLinkedMethods(mfa);
  const { methods, linked, action, setAction, save, close } = model;
  const title = action ? t(`methods.${action.kind}`) : "";
  const descriptions = {
    add: mfa ? "methods.keysMfaHint" : "methods.keysHint",
    remove: "methods.removeHint",
    approve: "methods.approveHint",
    link: "methods.linkHintSchool",
    unlink: "methods.unlinkHint",
    confirmLink: "methods.confirmHint",
  } as const;
  const description = action
    ? t(descriptions[action.kind], { name: action.kind === "remove" ? action.key.name : "" })
    : undefined;
  return (
    <Section title={t("methods.settings")} icon={<Fingerprint aria-hidden="true" />}>
      {linked.isPending ? (
        <LoadingState layout="inline" />
      ) : linked.isError ? (
        <ErrorState error={linked.error} onRetry={linked.refetch} />
      ) : (
        <SettingsList>
          {methods.passkey && linked.data.policy.passkey && (
            <SettingRow
              title={t("methods.keys")}
              description={
                mfa
                  ? t("methods.keyInfo", {
                      platforms: t("methods.platforms"),
                      rule: t(
                        linked.data.policy.passkey_alone ? "methods.skipCode" : "methods.keepCode",
                      ),
                    })
                  : t("methods.platforms")
              }
            >
              <Button size="sm" variant="secondary" onClick={() => setAction({ kind: "add" })}>
                {t("methods.add")}
              </Button>
            </SettingRow>
          )}
          {linked.data.passkeys.map((key) => (
            <SettingRow
              key={key.id}
              title={key.name}
              description={
                <>
                  {t(key.last_used_at ? "methods.used" : "methods.created")}{" "}
                  <DateText value={key.last_used_at ?? key.created_at} includeTime />
                </>
              }
            >
              <Button
                size="sm"
                variant="secondary"
                aria-label={t("methods.removeNamed", { name: key.name })}
                onClick={() => setAction({ kind: "remove", key })}
              >
                {t("methods.remove")}
              </Button>
            </SettingRow>
          ))}
          {((methods.school && linked.data.policy.school) || linked.data.school) && (
            <SettingRow title={t("methods.school")}>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setAction({ kind: linked.data.school ? "unlink" : "link" })}
              >
                {t(linked.data.school ? "methods.unlink" : "methods.link")}
              </Button>
            </SettingRow>
          )}
          {linked.data.policy.device && (
            <SettingRow title={t("methods.device")}>
              <Button size="sm" variant="secondary" onClick={() => setAction({ kind: "approve" })}>
                {t("methods.approve")}
              </Button>
            </SettingRow>
          )}
          {!linked.data.policy.passkey &&
            !linked.data.policy.device &&
            !(methods.school && linked.data.policy.school) && <p>{t("methods.restricted")}</p>}
        </SettingsList>
      )}
      {action && (
        <Dialog
          dismissOnBackdrop={false}
          open
          title={title}
          description={description}
          busy={save.isPending}
          onClose={close}
          size="compact"
        >
          <form
            className="ui-stack"
            id={form}
            onSubmit={(event) => {
              event.preventDefault();
              if (model.valid && !save.isPending) save.mutate();
            }}
          >
            {action.kind === "approve" && (
              <Input
                required
                label={t("methods.code")}
                value={model.value}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                onChange={(event) => model.setValue(event.target.value)}
              />
            )}
            {action.kind !== "confirmLink" && (
              <VerificationFields model={model} mfa={mfa} disabled={save.isPending} />
            )}
            {action.kind === "add" && (
              <Input
                placeholder={model.defaultName}
                label={t("methods.name")}
                value={model.value}
                autoComplete="off"
                onChange={(event) => model.setValue(event.target.value)}
              />
            )}
            <FormActions
              form={form}
              status={<SaveStatus error={model.message} pending={save.isPending} />}
              disabled={!model.valid}
              pending={save.isPending}
              submitTone={
                action.kind === "remove" || action.kind === "unlink" ? "danger" : undefined
              }
              submitLabel={action.kind === "add" ? t("methods.continue") : title}
              onCancel={close}
            />
          </form>
        </Dialog>
      )}
    </Section>
  );
}
