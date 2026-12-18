import { useQueryClient } from "@tanstack/react-query";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";

import { useTranslation } from "../../i18n/runtime";
import { usePathname, useRouter } from "../../routing";
import { RetryButton } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { refreshAuthUser } from "../session";
import { useAuthStore, useAuthUser } from "../store";
import { AuthFrame } from "./AuthFrame";

export function AuthProvider({
  children,
  fallback = <LoadingState />,
  layout = (content) => content,
  onRetry,
}: {
  children: ReactNode;
  fallback?: ReactNode;
  layout?: (content: ReactNode) => ReactNode;
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const user = useAuthUser();
  const hadUser = useRef(!!user);
  if (user) hadUser.current = true;
  const version = useAuthStore((state) => state.sessionVersion);
  const [state, setState] = useState<"loading" | "ready" | "error">(user ? "ready" : "loading");
  const [attempt, retry] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: The retry counter deliberately restarts this request.
  useEffect(() => {
    const controller = new AbortController();
    void refreshAuthUser(client, { signal: controller.signal })
      .then(() => {
        if (!controller.signal.aborted) setState("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setState(useAuthStore.getState().user ? "ready" : "error");
      });
    return () => controller.abort();
  }, [client, attempt]);
  useEffect(() => {
    if (state !== "ready") return;
    if (!user) router.replace(hadUser.current ? "/login?error=unauthorized" : "/login");
    else if (user.must_change_password && pathname !== "/app/settings/security")
      router.replace("/app/settings/security");
  }, [state, user, pathname, router]);
  if (state === "error") {
    function retrySession() {
      setState("loading");
      retry((value) => value + 1);
    }
    return (
      <AuthFrame title={t("auth.verifyFailed")} description={t("common.loadHelp")}>
        <RetryButton onRetry={onRetry ?? retrySession} />
      </AuthFrame>
    );
  }
  return layout(
    state === "loading" ? fallback : <Fragment key={version}>{user ? children : null}</Fragment>,
  );
}
