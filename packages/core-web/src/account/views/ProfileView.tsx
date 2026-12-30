import { Camera, Languages, Trash2, UserRound } from "lucide-react";
import { useRef, useState } from "react";

import { useRoleLabel } from "../../auth/roles";
import { accountDisplayName } from "../../auth/store";
import { useUnsavedChanges } from "../../hooks/useUnsavedChanges";
import { LanguageChoice } from "../../i18n/components/LanguageChoice";
import { useTranslation } from "../../i18n/runtime";
import { DateText } from "../../time/components/DateText";
import { Button } from "../../ui/actions/Button";
import { ProfileCard } from "../../ui/feedback/ProfilePreview";
import { SaveStatus } from "../../ui/feedback/SaveStatus";
import { ChoiceGroup } from "../../ui/forms/ChoiceGroup";
import { FileInput } from "../../ui/forms/FileInput";
import { FormActions } from "../../ui/forms/FormActions";
import { FormFeedback } from "../../ui/forms/FormFeedback";
import { Input } from "../../ui/forms/Input";
import { FormGrid } from "../../ui/layout/FormGrid";
import { Section } from "../../ui/layout/Page";
import { Panel } from "../../ui/layout/Panel";
import { SettingRow, SettingsWorkspace } from "../../ui/layout/Settings";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";
import { avatarAccept, avatarError } from "../avatar-policy";
import { AvatarCropDialog } from "../components/AvatarCropDialog";
import { ContactVerification } from "../components/ContactVerification";
import { useLanguageSettings } from "../hooks/useLanguageSettings";
import { useProfileSettings } from "../hooks/useProfileSettings";
import { useSettingsNavigation } from "../hooks/useSettingsNavigation";

export default function ProfileView() {
  const { t } = useTranslation();
  const language = useLanguageSettings();
  const roleLabel = useRoleLabel();
  const fileInput = useRef<HTMLInputElement>(null);
  const [photoError, setPhotoError] = useState<string>();
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const confirm = useConfirm();
  const model = useProfileSettings();
  const sources = model.user?.profile_sources;
  const schoolName = [sources?.school_first_name, sources?.school_last_name]
    .filter(Boolean)
    .join(" ");
  useUnsavedChanges(model.dirty);
  const { user, values, saveProfile, uploadAvatar, deleteAvatar, switchRole, setField } = model;
  const { active, items } = useSettingsNavigation([
    { id: "details", title: t("profile.information"), icon: UserRound },
    {
      id: "preferences",
      title: t(user?.roles && user.roles.length > 1 ? "profile.languageAndRole" : "language.label"),
      icon: Languages,
    },
  ]);
  return (
    <SettingsWorkspace label={t("nav.profile")} items={items}>
      {active === "details" ? (
        <>
          <Panel surface="card" padded className="profile-photo">
            <ProfileCard
              name={accountDisplayName(user) || t("nav.profile")}
              username={user?.username}
              avatarUrl={user?.avatar_url}
              detail={roleLabel(user?.active_role)}
            >
              {user?.created_at && (
                <p className="panel-description">
                  {t("account.memberSince")} <DateText value={user.created_at} />
                </p>
              )}
            </ProfileCard>
            <div className="page-actions">
              <Button
                variant="secondary"
                isLoading={uploadAvatar.isPending}
                disabled={deleteAvatar.isPending || uploadAvatar.isPending}
                onClick={() => fileInput.current?.click()}
              >
                <Camera className="size-4" aria-hidden="true" />
                {t("profile.changePhoto")}
              </Button>
              <FileInput
                ref={fileInput}
                aria-label={t("profile.photo")}
                accept={avatarAccept}
                disabled={uploadAvatar.isPending || deleteAvatar.isPending}
                onFiles={([file]) => {
                  if (!file) return;
                  const error = avatarError(file);
                  deleteAvatar.reset();
                  setPhotoError(error || undefined);
                  if (error) return;
                  setPhotoFile(file);
                }}
              />
              {user?.avatar_kind === "uploaded" && (
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label={t("profile.removePhoto")}
                  tone="danger"
                  onClick={() => {
                    setPhotoError(undefined);
                    deleteAvatar.mutate();
                  }}
                  disabled={deleteAvatar.isPending || uploadAvatar.isPending}
                >
                  <Trash2 className="size-4" />
                </Button>
              )}
            </div>
            {(photoError || deleteAvatar.isError) && (
              <FormFeedback error={photoError ?? deleteAvatar.error} />
            )}
          </Panel>

          <Section title={t("profile.information")} description={t("profile.description")}>
            {schoolName && (
              <SettingRow title={t("profile.schoolName")}>
                <p>{schoolName}</p>
              </SettingRow>
            )}
            <form
              className="ui-stack"
              onSubmit={(event) => {
                event.preventDefault();
                saveProfile.mutate();
              }}
            >
              <FormGrid as="fieldset" disabled={saveProfile.isPending}>
                <Input
                  label={t("profile.firstName")}
                  autoComplete="given-name"
                  readOnly={sources ? !sources.editable_fields.includes("first_name") : false}
                  value={values.first_name ?? ""}
                  onChange={(event) => setField("first_name", event.target.value)}
                />
                <Input
                  label={t("profile.lastName")}
                  autoComplete="family-name"
                  readOnly={sources ? !sources.editable_fields.includes("last_name") : false}
                  value={values.last_name ?? ""}
                  onChange={(event) => setField("last_name", event.target.value)}
                />
                <Input
                  className="ui-field-wide"
                  label={t("profile.displayName")}
                  autoComplete="nickname"
                  readOnly={sources ? !sources.editable_fields.includes("display_name") : false}
                  value={values.display_name ?? ""}
                  onChange={(event) => setField("display_name", event.target.value)}
                />
                <Input
                  label={t("profile.email")}
                  type="email"
                  description={
                    sources && user?.email && values.email === user.email
                      ? t(
                          sources.login_email_verified
                            ? "profile.verifiedAddress"
                            : "profile.unverifiedAddress",
                        )
                      : undefined
                  }
                  autoComplete="email"
                  readOnly={sources ? !sources.editable_fields.includes("email") : false}
                  value={values.email ?? ""}
                  onChange={(event) => setField("email", event.target.value)}
                />
                <Input
                  label={t("profile.phone")}
                  type="tel"
                  autoComplete="tel"
                  readOnly={sources ? !sources.editable_fields.includes("phone") : false}
                  value={values.phone ?? ""}
                  onChange={(event) => setField("phone", event.target.value)}
                />
              </FormGrid>
              {(!sources || sources.editable_fields.length > 0) && (
                <FormActions
                  dirty={model.dirty}
                  pending={saveProfile.isPending}
                  submitLabel={t("common.saveChanges")}
                  status={
                    <SaveStatus
                      dirty={model.dirty}
                      pending={saveProfile.isPending}
                      saved={saveProfile.isSuccess}
                      error={saveProfile.error}
                    />
                  }
                />
              )}
            </form>
          </Section>

          <ContactVerification />
        </>
      ) : (
        <>
          {user?.roles && user.roles.length > 1 && (
            <Section title={t("profile.activeRole")} description={t("profile.roleDescription")}>
              <ChoiceGroup
                label={t("profile.activeRole")}
                value={user.active_role ?? ""}
                disabled={switchRole.isPending}
                options={user.roles.map((role) => ({ value: role, label: roleLabel(role) }))}
                onChange={(role) => {
                  if (role === user.active_role) return;
                  confirm({
                    title: t("profile.changeRoleTitle"),
                    description: t("profile.changeRoleDescription"),
                    confirmLabel: t("profile.changeRole"),
                    onConfirm: () => switchRole.mutateAsync(role),
                  });
                }}
              />
            </Section>
          )}
          <Section title={t("language.label")} description={t("language.description")}>
            <LanguageChoice
              disabled={language.isPending}
              onChange={(locale) => language.mutate(locale)}
            />
            <FormFeedback
              status={
                language.isPending
                  ? t("language.saving")
                  : language.isSuccess
                    ? t("language.saved")
                    : undefined
              }
              saved={language.isSuccess}
              error={language.error}
              fallback={t("language.saveError")}
            />
          </Section>
        </>
      )}

      {photoFile && (
        <AvatarCropDialog
          file={photoFile}
          onSave={(file) => uploadAvatar.mutateAsync(file)}
          onClose={() => setPhotoFile(null)}
        />
      )}
    </SettingsWorkspace>
  );
}
