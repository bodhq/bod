import { type ReactNode, Suspense } from "react";

import { ThemeToggle } from "../../appearance/components/ThemeToggle";
import { LanguageChoice } from "../../i18n/components/LanguageChoice";
import { useTranslation } from "../../i18n/runtime";
import { Logo } from "../../ui/brand/Logo";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { PageHeader, useDocumentTitle } from "../../ui/layout/Page";
import { Panel } from "../../ui/layout/Panel";
import "../login.css";

export function AuthFrame({
  title,
  description,
  wide = false,
  children,
}: {
  title: string;
  description?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  useDocumentTitle(title);
  return (
    <div className="login-view">
      <div className="login-pattern" aria-hidden="true">
        <div className="login-pattern__tiles" />
      </div>
      <main className="login-main" data-wide={wide || undefined}>
        <div className="login-preferences">
          <LanguageChoice stretch={false} />
          <ThemeToggle />
        </div>
        <Panel className="login-panel">
          <PageHeader title={title} description={description} showBreadcrumbs={false} />
          <Suspense fallback={<LoadingState layout="detail" />}>{children}</Suspense>
        </Panel>
        <footer className="login-footer">
          {t("auth.poweredBy")} <Logo inline />
        </footer>
      </main>
    </div>
  );
}
