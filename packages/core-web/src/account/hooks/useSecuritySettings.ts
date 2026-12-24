import { changePasswordApiV1AuthChangePasswordPost } from "@bod/api-client/sdk.gen";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { apiClient } from "../../api/client";
import { queryContent } from "../../api/query-content";
import { apiData } from "../../api/result";
import {
  useRevokeMultipleSessions,
  useRevokeSession,
  useSessions,
} from "../../auth/hooks/useSessions";
import { loginDestination } from "../../auth/routes";
import { useAuthStore } from "../../auth/store";
import { useUnsavedChanges } from "../../hooks/useUnsavedChanges";
import { messageError, useTranslation } from "../../i18n/runtime";
import { useRouter } from "../../routing";
import { toast } from "../../ui/feedback/toast";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";

export function useSecuritySettings(showDevices: boolean) {
  const { t } = useTranslation();
  const router = useRouter();
  function deviceName(agent: string | null) {
    if (!agent) return t("security.unknownDevice");
    const browser = /Edg(?:e|A|iOS)?\//.test(agent)
      ? "Edge"
      : /Firefox\/|FxiOS\//.test(agent)
        ? "Firefox"
        : /Chrome\/|CriOS\//.test(agent)
          ? "Chrome"
          : /Safari\//.test(agent)
            ? "Safari"
            : t("security.browser");
    const system = /Android/.test(agent)
      ? "Android"
      : /iPhone|iPad/.test(agent)
        ? "iOS"
        : /Windows/.test(agent)
          ? "Windows"
          : /Macintosh|Mac OS/.test(agent)
            ? "macOS"
            : /Linux/.test(agent)
              ? "Linux"
              : null;
    return system ? t("security.deviceName", { browser, system }) : browser;
  }

  const confirm = useConfirm();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<Error | null>(null);
  useUnsavedChanges(!!(currentPassword || newPassword || confirmPassword));
  const updatePassword = (setter: (value: string) => void, value: string) => {
    setPasswordError(null);
    setter(value);
  };
  const changePassword = useMutation({
    onMutate: () => useAuthStore.getState().sessionVersion,
    mutationFn: async () => {
      if (newPassword !== confirmPassword)
        throw messageError({ namespace: "core", key: "security.passwordMismatch" });
      if (!/\S/.test(newPassword)) {
        throw messageError({ namespace: "core", key: "security.passwordBlank" });
      }
      const result = await changePasswordApiV1AuthChangePasswordPost({
        client: apiClient,
        body: { current_password: currentPassword, new_password: newPassword },
      });
      return apiData(result);
    },
    onSuccess: (user, _variables, version) => {
      if (version !== useAuthStore.getState().sessionVersion) return;
      const firstPassword = !!useAuthStore.getState().user?.must_change_password;
      if (user) useAuthStore.getState().setUser(user);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordError(null);
      toast.success(t("security.passwordChanged"));
      if (firstPassword && user) router.replace(loginDestination(user));
    },
    onError: (error: Error, _variables, version) => {
      if (version === useAuthStore.getState().sessionVersion) setPasswordError(error);
    },
  });
  const sessionQuery = useSessions(showDevices);
  const { data: sessions, isLoading, isError, error, refetch: refetchSessions } = sessionQuery;
  const revokeMutation = useRevokeSession();
  const revokeMultipleMutation = useRevokeMultipleSessions();
  const currentSessionId = sessions?.find((session) => session.is_current)?.id ?? null;
  const handleRevoke = (sessionId: string) => {
    if (!currentSessionId || sessionId === currentSessionId) {
      confirm({
        title: t("security.signOutTitle"),
        description: currentSessionId
          ? t("security.signOutCurrentDescription")
          : t("security.signOutUnknownDescription"),
        confirmLabel: t("security.signOut"),
        destructive: true,
        onConfirm: async () => {
          await revokeMutation.mutateAsync(sessionId);
        },
      });
    } else {
      revokeMutation.mutate(sessionId);
    }
  };
  const handleRevokeAllOther = () => {
    if (!sessions || !currentSessionId) return;
    const others = sessions.filter((s) => s.id !== currentSessionId).map((s) => s.id);
    if (others.length === 0) return;
    revokeMultipleMutation.mutate(others);
  };
  const handleRevokeAll = () => {
    if (!sessions) return;
    const all = sessions.map((s) => s.id);
    confirm({
      title: t("security.signOutAllTitle"),
      description: t("security.signOutAllDescription"),
      confirmLabel: t("security.signOutAll"),
      destructive: true,
      onConfirm: async () => {
        await revokeMultipleMutation.mutateAsync(all);
      },
    });
  };
  const errorFields =
    passwordError?.message === t("security.passwordMismatch") ||
    passwordError?.message === t("security.passwordBlank")
      ? ["new", "confirmation"]
      : passwordError &&
          "code" in passwordError &&
          passwordError.code === "AUTH_INVALID_CREDENTIALS"
        ? ["current"]
        : [];
  return {
    deviceName,
    currentPassword,
    setCurrentPassword: (value: string) => updatePassword(setCurrentPassword, value),
    newPassword,
    setNewPassword: (value: string) => updatePassword(setNewPassword, value),
    confirmPassword,
    setConfirmPassword: (value: string) => updatePassword(setConfirmPassword, value),
    passwordError: passwordError?.message ?? null,
    passwordErrorFields: errorFields,
    setPasswordError,
    changePassword,
    sessionContent: queryContent(sessionQuery, (items) =>
      items.map((session) => ({ ...session, deviceName: deviceName(session.user_agent) })),
    ),
    sessions: sessions?.map((session) => ({
      ...session,
      deviceName: deviceName(session.user_agent),
    })),
    isLoading,
    isError,
    error,
    refetchSessions,
    revokeMutation,
    revokeMultipleMutation,
    currentSessionId,
    handleRevoke,
    handleRevokeAllOther,
    handleRevokeAll,
  };
}
