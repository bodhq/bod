import type { ProfilePatch, UserPublic } from "@bod/api-client/types.gen";

import {
  deleteMyAvatarApiV1UsersMeAvatarDelete,
  updateProfileApiV1UsersMePatch,
  uploadMyAvatarApiV1UsersMeAvatarPut,
} from "@bod/api-client/sdk.gen";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { apiClient } from "../../api/client";
import { apiData, apiVoid } from "../../api/result";
import { getMe } from "../../auth/api";
import { useSwitchRole } from "../../auth/hooks/useSwitchRole";
import { hasSameAuthContext, useAuthStore, useAuthUser } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { toast } from "../../ui/feedback/toast";

type ProfileValues = Pick<
  ProfilePatch,
  "display_name" | "first_name" | "last_name" | "email" | "phone"
>;

function profileValues(user: UserPublic | null): ProfileValues {
  return {
    display_name: user?.display_name ?? "",
    first_name: user?.first_name ?? "",
    last_name: user?.last_name ?? "",
    email: user?.email ?? "",
    phone: user?.phone ?? "",
  };
}

export function useProfileSettings() {
  const { t } = useTranslation();
  const user = useAuthUser();
  const queryClient = useQueryClient();
  const [values, setValues] = useState<ProfileValues>(() => profileValues(user));
  const [dirty, setDirty] = useState(false);
  const identity = useRef(user?.id);
  useEffect(() => {
    if (identity.current !== user?.id) {
      identity.current = user?.id;
      setValues(profileValues(user));
      setDirty(false);
    }
  }, [user]);
  const syncUser = (next: Partial<UserPublic>) => {
    const current = useAuthStore.getState().user;
    if (current && current.id === user?.id && current.active_role === user?.active_role) {
      // odpoved upravy profilu nesmi prepsat samostatne ulozeny jazyk
      const updated = {
        ...current,
        ...next,
        profile_sources:
          next.profile_sources ??
          (current.profile_sources
            ? {
                ...current.profile_sources,
                login_email_verified:
                  next.email === undefined || next.email === current.email
                    ? current.profile_sources.login_email_verified
                    : !!next.email_verified_at,
              }
            : undefined),
        locale: current.locale,
      };
      if (!hasSameAuthContext(current, updated)) queryClient.clear();
      useAuthStore.getState().setUser(updated);
    }
  };
  const saveProfile = useMutation({
    onMutate: () => useAuthStore.getState().sessionVersion,
    mutationFn: async () => {
      const body: ProfilePatch = {
        display_name: values.display_name?.trim() || null,
        first_name: values.first_name?.trim() || null,
        last_name: values.last_name?.trim() || null,
        email: values.email?.trim() || null,
        phone: values.phone?.trim() || null,
      };
      const sources = user?.profile_sources;
      if (sources)
        for (const key of Object.keys(body) as (keyof ProfilePatch)[])
          if (!sources.editable_fields.includes(key)) delete body[key];
      const result = await updateProfileApiV1UsersMePatch({ client: apiClient, body });
      return apiData(result);
    },
    onSuccess: (data, _variables, version) => {
      if (version !== useAuthStore.getState().sessionVersion) return;
      syncUser(data);
      setValues(profileValues(data));
      setDirty(false);
      toast.success(t("profile.saved"));
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const uploadAvatar = useMutation({
    onMutate: () => useAuthStore.getState().sessionVersion,
    mutationFn: async (file: File) => {
      const result = await uploadMyAvatarApiV1UsersMeAvatarPut({
        client: apiClient,
        body: file,
        headers: { "Content-Type": file.type },
      });
      return apiData(result);
    },
    onSuccess: (data, _variables, version) => {
      if (version !== useAuthStore.getState().sessionVersion) return;
      syncUser(data);
      toast.success(t("profile.photoChanged"));
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const deleteAvatar = useMutation({
    onMutate: () => useAuthStore.getState().sessionVersion,
    mutationFn: async () => {
      const result = await deleteMyAvatarApiV1UsersMeAvatarDelete({ client: apiClient });
      apiVoid(result);
      return getMe();
    },
    onSuccess: (data, _variables, version) => {
      if (version !== useAuthStore.getState().sessionVersion) return;
      syncUser(data);
      toast.success(t("profile.photoRemoved"));
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const switchRole = useSwitchRole();
  const setField = (field: keyof ProfileValues, value: string) => {
    setDirty(true);
    setValues((current) => ({ ...current, [field]: value }));
  };
  return {
    user,
    values,
    dirty,
    saveProfile,
    uploadAvatar,
    deleteAvatar,
    switchRole,
    setField,
  };
}
