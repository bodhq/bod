import { Fragment, type ReactNode, useEffect, useRef } from "react";
import { useLocation } from "react-router";

import { useTranslation } from "../../i18n/runtime";
import { useRouter } from "../../routing";
import { RetryButton } from "../../ui/feedback/ErrorState";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { RecoveryContent } from "../../ui/feedback/RecoveryPage";
import { NavigationLink } from "../../ui/navigation/NavigationButton";
import { useSessionCheck } from "../hooks/useSessionCheck";
import { authPaths } from "../routes";
import { useAuthStore } from "../store";
import { AuthScene } from "./AuthFrame";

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
  const router = useRouter();
  const { pathname, search, hash } = useLocation();
  const { user, state, retry } = useSessionCheck("protected");
  const changePassword = user?.must_change_password && pathname !== authPaths.security;
  const hadUser = useRef(!!user);
  if (user) hadUser.current = true;
  const version = useAuthStore((state) => state.sessionVersion);
  useEffect(() => {
    if (state !== "ready") return;
    if (!user) {
      if (hadUser.current) router.replace(`${authPaths.login}?error=unauthorized`);
      else router.replace(authPaths.login, { state: { returnTo: pathname + search + hash } });
    } else if (changePassword) router.replace(authPaths.security);
  }, [state, user, changePassword, pathname, search, hash, router]);
  if (state === "error" || state === "retrying") {
    return (
      <AuthScene>
        <RecoveryContent
          kind="load"
          title={t("auth.verifyFailed")}
          description={t("common.loadHelp")}
        >
          <RetryButton onRetry={onRetry ?? retry} pending={state === "retrying"} />
          <NavigationLink href={authPaths.login} replace>
            {t("auth.signIn")}
          </NavigationLink>
        </RecoveryContent>
      </AuthScene>
    );
  }
  return layout(
    state === "loading" || !user || changePassword ? (
      fallback
    ) : (
      <Fragment key={version}>{children}</Fragment>
    ),
  );
}
