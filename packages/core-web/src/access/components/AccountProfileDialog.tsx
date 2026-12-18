import type { UserRead } from "@bod/api-client/types.gen";
import type { FieldDefinition } from "../../records/types";
import type { useAccessManagement } from "../hooks/useAccessManagement";

import {
  deleteAvatarApiV1UsersUserIdAvatarDelete,
  uploadAvatarApiV1UsersUserIdAvatarPut,
  userApiV1AdminUsersUserIdGet,
} from "@bod/api-client/sdk.gen";
import { zUserPatch } from "@bod/api-client/zod.gen";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { createPortal } from "react-dom";

import { AvatarCropDialog } from "../../account/components/AvatarCropDialog";
import { apiClient } from "../../api/client";
import { apiData, apiVoid } from "../../api/result";
import { refreshAuthUser } from "../../auth/session";
import { useAuthStore, useAuthUser } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { RecordDialog } from "../../records/components/RecordDialog";
import { recordQueries } from "../../records/queries";
import { Button } from "../../ui/actions/Button";
import { Avatar } from "../../ui/feedback/Avatar";
import { ErrorState } from "../../ui/feedback/ErrorState";
import { Input } from "../../ui/forms/Input";
import { DetailSection } from "../../ui/layout/Detail";

export function AccountProfileDialog({
  account,
  model,
  onClose,
}: {
  account: UserRead;
  model: ReturnType<typeof useAccessManagement>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const fields: FieldDefinition[] = [
    {
      name: "username",
      label: t("access.username"),
      type: "string",
      required: true,
      nullable: false,
      maxLength: 64,
    },
    ...[
      { name: "first_name", label: t("profile.firstName") },
      { name: "last_name", label: t("profile.lastName") },
      { name: "display_name", label: t("profile.displayName") },
    ].map((field) => ({
      ...field,
      type: "string" as const,
      required: false,
      nullable: true,
      maxLength: 150,
    })),
    {
      name: "email",
      label: t("profile.email"),
      type: "email",
      required: false,
      nullable: true,
      maxLength: 254,
    },
    {
      name: "phone",
      label: t("profile.phone"),
      type: "string",
      required: false,
      nullable: true,
      maxLength: 32,
    },
  ];
  const client = useQueryClient();
  const user = useAuthUser();
  const canPhoto = account.id !== user?.id || !!user?.permissions?.includes("profile.self.update");
  const [cropping, setCropping] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState("");
  const [avatar, setAvatar] = useState<Pick<UserRead, "avatar_url" | "avatar_kind">>(account);
  const photo = useMutation({
    onMutate: () => useAuthStore.getState().sessionVersion,
    mutationFn: async (file: File | null) => {
      if (!file) {
        apiVoid(
          await deleteAvatarApiV1UsersUserIdAvatarDelete({
            client: apiClient,
            path: { user_id: account.id },
          }),
        );
        return apiData(
          await userApiV1AdminUsersUserIdGet({
            client: apiClient,
            path: { user_id: account.id },
          }),
        );
      }
      if (file.size > 5 * 1024 * 1024) throw new Error(t("profile.photoSizeError"));
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
        throw new Error(t("profile.photoTypeError"));
      return apiData(
        await uploadAvatarApiV1UsersUserIdAvatarPut({
          client: apiClient,
          path: { user_id: account.id },
          body: file,
          headers: { "Content-Type": file.type },
        }),
      );
    },
    onSuccess: async (data, _file, version) => {
      if (version !== useAuthStore.getState().sessionVersion) return;
      setAvatar(data);
      await Promise.all([
        client.invalidateQueries({ queryKey: ["access", "users"] }),
        client.invalidateQueries({ queryKey: recordQueries.directory().queryKey }),
        client.invalidateQueries({ queryKey: ["access", "audit"] }),
      ]);
      if (useAuthStore.getState().user?.id === account.id) await refreshAuthUser(client);
    },
  });
  return (
    <RecordDialog
      title={t("access.editAccount", { name: account.display_name || account.username })}
      editing
      initial={{ ...account }}
      fields={fields}
      busy={photo.isPending}
      onClose={onClose}
      onSave={async (body) => {
        const version = useAuthStore.getState().sessionVersion;
        await model.updateAccount.mutateAsync({ account, patch: zUserPatch.parse(body) });
        if (version !== useAuthStore.getState().sessionVersion) return;
        if (useAuthStore.getState().user?.id === account.id) await refreshAuthUser(client);
        onClose();
      }}
    >
      {canPhoto && (
        <DetailSection title={t("profile.photo")}>
          <Avatar
            src={avatar.avatar_url}
            name={account.display_name || account.username}
            className="size-16"
          />
          <Input
            type="file"
            label={t("access.uploadPhoto")}
            description={t("access.photoDescription")}
            accept="image/png,image/jpeg,image/webp"
            disabled={photo.isPending || model.updateAccount.isPending}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              setPhotoError("");
              if (file.size > 5 * 1024 * 1024) setPhotoError(t("profile.photoSizeError"));
              else if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
                setPhotoError(t("profile.photoTypeError"));
              else setCropping(file);
            }}
          />
          {avatar.avatar_kind === "uploaded" && (
            <Button
              variant="secondary"
              disabled={photo.isPending || model.updateAccount.isPending}
              onClick={() => photo.mutate(null)}
            >
              {t("access.removePhoto")}
            </Button>
          )}
          {photo.isPending && <p role="status">{t("access.savingPhoto")}</p>}
          {photo.isSuccess && <p role="status">{t("access.photoSaved")}</p>}
          {photoError && <ErrorState message={photoError} />}
          {photo.isError && <ErrorState error={photo.error} />}
          {cropping &&
            createPortal(
              <AvatarCropDialog
                file={cropping}
                onSave={(file) => photo.mutateAsync(file)}
                onClose={() => setCropping(null)}
              />,
              document.body,
            )}
        </DetailSection>
      )}
    </RecordDialog>
  );
}
