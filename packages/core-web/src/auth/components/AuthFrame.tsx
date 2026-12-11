import { type ReactNode, Suspense } from "react";

import { ThemeToggle } from "../../appearance/ThemeToggle";
import { LanguageChoice } from "../../i18n/LanguageChoice";
import { useTranslation } from "../../i18n/runtime";
import { Logo } from "../../ui/brand/Logo";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { PageHeader, useDocumentTitle } from "../../ui/layout/Page";
import { Panel } from "../../ui/layout/Panel";
import "../login.css";

export function AuthFrame({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  useDocumentTitle(title);
  return (
    <div className="login-view">
      <div className="login-pattern" aria-hidden="true">
        <div className="login-pattern__tiles" />
      </div>
      <main className="login-main">
        <Panel className="login-panel">
          <PageHeader
            title={title}
            description={description}
            showAppActions={false}
            showBreadcrumbs={false}
          />
          <Suspense fallback={<LoadingState layout="detail" />}>
            {children}
            <div className="login-preferences">
              <LanguageChoice />
              <ThemeToggle />
            </div>
          </Suspense>
        </Panel>
        <footer className="login-footer">
          <span>{t("auth.poweredBy")}</span>
          <Logo className="login-logo" />
        </footer>
      </main>
    </div>
  );
}
