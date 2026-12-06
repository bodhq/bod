import { Camera, Trash2, UserRound } from "lucide-react";
import { useRef } from "react";

import { useRoleLabel } from "../../auth/roles";
import { useUnsavedChanges } from "../../hooks/useUnsavedChanges";
import { LanguageChoice } from "../../i18n/LanguageChoice";
import { useTranslation } from "../../i18n/runtime";
import { Button } from "../../ui/actions/Button";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { SaveStatus } from "../../ui/feedback/SaveStatus";
import { toast } from "../../ui/feedback/toast";
import { FormActions } from "../../ui/forms/FormActions";
import { Input } from "../../ui/forms/Input";
import { Section } from "../../ui/layout/Page";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";
import "../account.css";
import { useLanguageSettings } from "../hooks/useLanguageSettings";
import { useProfileSettings } from "../hooks/useProfileSettings";
import { AccountPage } from "../layout/AccountPage";

export default function ProfileView() {
  const { t } = useTranslation();
  const language = useLanguageSettings();
  const roleLabel = useRoleLabel();
  const fileInput = useRef<HTMLInputElement>(null);
  const confirm = useConfirm();
  const model = useProfileSettings();
  useUnsavedChanges(model.dirty);
  const {
    user,
    values,
    avatarError,
    setAvatarError,
    saveProfile,
    uploadAvatar,
    deleteAvatar,
    switchRole,
    setField,
  } = model;
  return (
    <AccountPage title={t("nav.profile")}>
      <section className="account-settings">
        <Section title={t("language.label")} description={t("language.description")}>
          <LanguageChoice
            disabled={language.isPending}
            onChange={(locale) => language.mutate(locale)}
          />
          {language.isError && (
            <ErrorState title={t("language.saveError")} error={language.error} />
          )}
          <p role="status" aria-atomic="true" className="ui-save-status">
            {language.isPending
              ? t("language.saving")
              : language.isSuccess
                ? t("language.saved")
                : ""}
          </p>
        </Section>
        <Section title={t("profile.photo")} description={t("profile.photoDescription")}>
          <div className="profile-photo">
            <div className="profile-avatar">
              {user?.avatar_url && !avatarError ? (
                // Avatar URL is served by the same API origin and can change after each upload.
                <img
                  src={user.avatar_url}
                  alt={t("profile.photo")}
                  onError={() => setAvatarError(true)}
                  className="size-full object-cover"
                />
              ) : (
                <UserRound aria-hidden="true" className="size-7" />
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                isLoading={uploadAvatar.isPending}
                onClick={() => fileInput.current?.click()}
              >
                <Camera className="size-4" aria-hidden="true" />
                {t("profile.changePhoto")}
              </Button>
              <input
                ref={fileInput}
                hidden
                aria-label={t("profile.photo")}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={uploadAvatar.isPending}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (!file) return;
                  if (file.size > 5 * 1024 * 1024) return toast.error(t("profile.photoSizeError"));
                  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
                    return toast.error(t("profile.photoTypeError"));
                  uploadAvatar.mutate(file);
                }}
              />
              {user?.avatar_url && (
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={t("profile.removePhoto")}
                  onClick={() => deleteAvatar.mutate()}
                  disabled={deleteAvatar.isPending}
                >
                  <Trash2 className="size-4" />
                </Button>
              )}
            </div>
          </div>
          {avatarError && (
            <p className="field-error" role="alert">
              {t("profile.photoLoadError")}
            </p>
          )}
        </Section>

        <Section title={t("profile.information")} description={t("profile.description")}>
          <form
            className="account-form"
            onSubmit={(event) => {
              event.preventDefault();
              saveProfile.mutate();
            }}
          >
            <fieldset disabled={saveProfile.isPending} className="account-form-grid">
              <Input
                label={t("profile.firstName")}
                autoComplete="given-name"
                value={values.first_name ?? ""}
                onChange={(event) => setField("first_name", event.target.value)}
              />
              <Input
                label={t("profile.lastName")}
                autoComplete="family-name"
                value={values.last_name ?? ""}
                onChange={(event) => setField("last_name", event.target.value)}
              />
              <Input
                label={t("profile.displayName")}
                autoComplete="nickname"
                value={values.display_name ?? ""}
                onChange={(event) => setField("display_name", event.target.value)}
              />
              <Input
                label={t("profile.email")}
                type="email"
                autoComplete="email"
                value={values.email ?? ""}
                onChange={(event) => setField("email", event.target.value)}
              />
              <Input
                label={t("profile.phone")}
                type="tel"
                autoComplete="tel"
                value={values.phone ?? ""}
                onChange={(event) => setField("phone", event.target.value)}
              />
              <Input label={t("auth.username")} value={user?.username ?? ""} readOnly />
            </fieldset>
            {saveProfile.isError && (
              <ErrorState title={t("profile.saveError")} error={saveProfile.error} />
            )}
            <FormActions
              pending={saveProfile.isPending}
              submitLabel={t("common.saveChanges")}
              status={
                <SaveStatus
                  dirty={model.dirty}
                  pending={saveProfile.isPending}
                  saved={saveProfile.isSuccess}
                  error={saveProfile.isError}
                />
              }
            />
          </form>
        </Section>

        {user?.roles && user.roles.length > 1 && (
          <Section title={t("profile.activeRole")} description={t("profile.roleDescription")}>
            <div className="flex flex-wrap gap-2">
              {user.roles.map((role) => (
                <Button
                  key={role}
                  variant="choice"
                  aria-pressed={user.active_role === role}
                  onClick={() => {
                    if (role === user.active_role) return;
                    confirm({
                      title: t("profile.changeRoleTitle"),
                      description: t("profile.changeRoleDescription"),
                      confirmLabel: t("profile.changeRole"),
                      destructive: false,
                      onConfirm: async () => {
                        await switchRole.mutateAsync(role);
                      },
                    });
                  }}
                  disabled={switchRole.isPending}
                >
                  {roleLabel(role)}
                </Button>
              ))}
            </div>
          </Section>
        )}
      </section>
    </AccountPage>
  );
}
