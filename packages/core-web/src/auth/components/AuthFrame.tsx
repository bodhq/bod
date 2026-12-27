import { type ReactNode, Suspense } from "react";

import { ThemeToggle } from "../../appearance/components/ThemeToggle";
import { LanguageChoice } from "../../i18n/components/LanguageChoice";
import { useTranslation } from "../../i18n/runtime";
import { EntryHeader } from "../../ui/brand/EntryHeader";
import { GlassBackdrop } from "../../ui/brand/GlassBackdrop";
import { Logo } from "../../ui/brand/Logo";
import { LoadingState } from "../../ui/feedback/LoadingState";
import { PageHeader, useDocumentTitle } from "../../ui/layout/Page";
import { Panel } from "../../ui/layout/Panel";
import { useAuthLayout } from "../hooks/useAuthLayout";

// pro cele vstupni prostredi, uvnitr neopakuj pozadi.
export function AuthScene({ wide, children }: { wide?: boolean; children: ReactNode }) {
  const { t } = useTranslation();
  const main = useAuthLayout();
  return (
    <div className="login-scene">
      <GlassBackdrop className="login-glass ui-glass-art" />
      <div className="login-view">
        <EntryHeader>
          <div className="login-preferences ui-control-surface">
            <LanguageChoice compact />
            <ThemeToggle />
          </div>
        </EntryHeader>
        <main ref={main} tabIndex={-1} className="login-main" data-wide={wide || undefined}>
          <Panel surface="card" className="login-panel">
            {children}
          </Panel>
        </main>
        <footer className="login-footer">
          {t("auth.poweredBy")} <Logo inline />
        </footer>
      </div>
    </div>
  );
}

type AuthContentProps = { title: string; description?: string; children: ReactNode };

// pro obsah jednoho kroku uvnitr AuthScene, pro vstupy pouzij AuthForm.
export function AuthContent({ title, description, children }: AuthContentProps) {
  useDocumentTitle(title);
  return (
    <>
      <PageHeader title={title} description={description} showBreadcrumbs={false} />
      <Suspense fallback={<LoadingState layout="detail" />}>{children}</Suspense>
    </>
  );
}

export function AuthFrame({ wide, ...content }: AuthContentProps & { wide?: boolean }) {
  return (
    <AuthScene wide={wide}>
      <AuthContent {...content} />
    </AuthScene>
  );
}
