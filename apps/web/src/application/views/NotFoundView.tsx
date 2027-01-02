import {
  authPaths,
  ButtonLink,
  RecoveryContent,
  RecoveryPage,
  Skeleton,
  useSessionCheck,
  useTranslation,
} from "@bod/core";

function PublicReturn() {
  const { t } = useTranslation();
  const { state, user } = useSessionCheck("public");
  if (state === "loading") return <Skeleton variant="control" />;
  return (
    <ButtonLink href={user ? authPaths.home : authPaths.login} variant="primary" replace>
      {t(user ? "nav.goToOverview" : "auth.signIn")}
    </ButtonLink>
  );
}

export function NotFoundView({ scope }: { scope: "public" | "protected" }) {
  const { t } = useTranslation("application");
  const content = {
    kind: "not-found" as const,
    title: t("pageNotFound"),
    description: t(scope === "public" ? "invalidLink" : "pageNotFoundHelp"),
  };
  return scope === "public" ? (
    <RecoveryContent {...content}>
      <PublicReturn />
    </RecoveryContent>
  ) : (
    <RecoveryPage {...content} homeHref={authPaths.home} />
  );
}
