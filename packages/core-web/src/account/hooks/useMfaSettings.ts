import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { usePermissions } from "../../auth/hooks/usePermissions";
import { identityApi } from "../../auth/identity-api";
import { authPaths } from "../../auth/routes";
import { replaceAuthUser } from "../../auth/session";
import { useAuthStore, useAuthUser } from "../../auth/store";
import { secondFactor, validOtp, validSecondFactor } from "../../auth/validations";
import { useUnsavedChanges } from "../../hooks/useUnsavedChanges";
import { useTranslation } from "../../i18n/runtime";
import { useRouter } from "../../routing";

const enrollmentLifetime = 15 * 60 * 1000;

export function useMfaStatus(paused = false) {
  const can = usePermissions();
  const user = useAuthUser();
  const required = !!user?.mfa_setup_required && !user.must_change_password;
  const canRead = can("profile.self.read");
  const canManage = canRead && can("profile.self.update");
  const status = useQuery({
    queryKey: ["identity", "mfa"],
    queryFn: ({ signal }) => identityApi.status(signal),
    enabled: (canRead || required) && !paused,
  });
  // povinny zapis povoluje jen stav, zahajeni a potvrzeni druheho faktoru
  const canEnroll = (required || canManage) && status.data?.enabled === false;
  return { status, required, canRead, canManage, canEnroll };
}

export function useMfaSettings(onEnrollment: (codes: string[]) => void) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [factor, setFactor] = useState("");
  const [action, setAction] = useState<"rotate" | "disable">("rotate");
  const [enrollment, setEnrollment] = useState<{ uri: string; secret: string; expires: number }>();
  const [expired, setExpired] = useState(false);
  const [recovery, setRecovery] = useState<string[]>();
  const { status, required, canManage, canEnroll } = useMfaStatus(!!enrollment || !!recovery);
  const enabled = status.data?.enabled === true;
  const canSubmit = canEnroll || (canManage && enabled && !enrollment);

  function clearProof() {
    setPassword("");
    setFactor("");
    setEnrollment(undefined);
  }
  const save = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async () => {
      if (!canSubmit || !status.data || status.isError || status.isFetching) return;
      const version = useAuthStore.getState().sessionVersion;
      if (enrollment) {
        if (Date.now() >= enrollment.expires) {
          clearProof();
          setExpired(true);
          return;
        }
        const { codes } = await identityApi.confirm({ password, otp: factor });
        if (version !== useAuthStore.getState().sessionVersion) return;
        clearProof();
        onEnrollment(codes);
        await replaceAuthUser(client, null, version);
      } else if (!enabled) {
        setExpired(false);
        const expires = Date.now() + enrollmentLifetime;
        const { provisioning_uri: uri } = await identityApi.enroll({ password });
        if (version !== useAuthStore.getState().sessionVersion) return;
        const link = URL.canParse(uri) ? new URL(uri) : null;
        const secret = link?.searchParams.get("secret");
        if (link?.protocol !== "otpauth:" || link.hostname !== "totp" || !secret) {
          throw new Error(t("identity.invalidSetup"));
        }
        setEnrollment({ uri, secret, expires });
      } else if (action === "rotate") {
        const { codes } = await identityApi.rotate({ password, ...secondFactor(factor) });
        if (version !== useAuthStore.getState().sessionVersion) return;
        setRecovery(codes);
        clearProof();
      } else {
        await identityApi.disable({ password, ...secondFactor(factor) });
        clearProof();
        if (await replaceAuthUser(client, null, version)) router.replace(authPaths.login);
      }
    },
  });
  useUnsavedChanges(!!recovery || !!enrollment || save.isPending);

  useEffect(() => {
    if (!enrollment || save.isPending) return;
    const timeout = window.setTimeout(
      () => {
        setExpired(true);
        setPassword("");
        setFactor("");
        setEnrollment(undefined);
      },
      Math.max(0, enrollment.expires - Date.now()),
    );
    return () => window.clearTimeout(timeout);
  }, [enrollment, save.isPending]);

  const valid =
    !!password && (enrollment ? validOtp(factor) : !enabled || validSecondFactor(factor));
  return {
    status,
    required,
    canAccess: canManage || (required && !enabled),
    enabled,
    enrollment,
    expired,
    recovery,
    action,
    changeAction(next: typeof action) {
      setAction(next);
      setFactor("");
      save.reset();
    },
    password,
    setPassword,
    factor,
    setFactor,
    save,
    valid: valid && !status.isError && !status.isFetching && !save.isPending && canSubmit,
    back() {
      if (enrollment) {
        clearProof();
        save.reset();
      } else router.push("/app/settings/security");
    },
    async finish() {
      setRecovery(undefined);
      save.reset();
      await status.refetch();
    },
  };
}
