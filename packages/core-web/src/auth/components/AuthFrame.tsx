import { type ReactNode, Suspense } from "react";

import { ThemeToggle } from "../../appearance/components/ThemeToggle";
import { LanguageChoice } from "../../i18n/components/LanguageChoice";
import { useTranslation } from "../../i18n/runtime";
import { GlassBackdrop } from "../../ui/brand/GlassBackdrop";
import { Logo } from "../../ui/brand/Logo";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { PageHeader, useDocumentTitle } from "../../ui/layout/Page";
import { Panel } from "../../ui/layout/Panel";
import { useAuthViewport } from "../hooks/useAuthViewport";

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
  const viewport = useAuthViewport();
  useDocumentTitle(title);
  return (
    <div className="login-scene">
      <GlassBackdrop className="login-glass" />
      <div ref={viewport} className="login-view">
        <main className="login-main" data-wide={wide || undefined}>
          <Panel className="login-panel">
            <div className="login-preferences">
              <LanguageChoice compact />
              <ThemeToggle />
            </div>
            <PageHeader title={title} description={description} showBreadcrumbs={false} />
            <Suspense fallback={<LoadingState layout="detail" />}>{children}</Suspense>
          </Panel>
        </main>
        <footer className="login-footer">
          {t("auth.poweredBy")} <Logo inline />
        </footer>
      </div>
    </div>
  );
}
