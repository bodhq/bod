import { FileWarning, LayoutDashboard, LockKeyhole, Search, Unplug } from "lucide-react";
import { type ReactNode, useContext } from "react";

import { useTranslation } from "../../i18n/runtime";
import { ButtonLink } from "../actions/Button";
import { Page, useDocumentTitle } from "../layout/Page";
import { Panel, PanelHeader } from "../layout/Panel";
import { OpenCommands } from "../navigation/commands";
import { NavigationButton } from "../navigation/NavigationButton";
import { RetryButton } from "./ErrorState";

type RecoveryPageProps = {
  title: string;
  description: string;
} & (
  | { kind: "not-found" | "forbidden"; homeHref: string; onRetry?: never }
  | { kind: "load" | "render"; homeHref?: string; onRetry: () => unknown }
);

function RecoveryMark({ kind }: Pick<RecoveryPageProps, "kind">) {
  if (kind === "not-found") {
    return (
      <div className="ui-recovery-code" aria-hidden="true">
        {404}
      </div>
    );
  }
  const Icon = { load: Unplug, render: FileWarning, forbidden: LockKeyhole }[kind];
  return <Icon className="ui-recovery-icon" aria-hidden="true" />;
}

// pro obsah obnovy ve stavajici plose, pro celou stranku pouzij RecoveryPage.
export function RecoveryContent({
  kind,
  title,
  description,
  children,
}: Pick<RecoveryPageProps, "kind" | "title" | "description"> & { children: ReactNode }) {
  const prefix = kind === "not-found" ? "404 " : "";
  useDocumentTitle(prefix + title);
  return (
    <div className="ui-recovery-content">
      <RecoveryMark kind={kind} />
      <div role={kind === "load" || kind === "render" ? "alert" : "status"}>
        <PanelHeader
          level="h1"
          title={
            <>
              {prefix && <span className="sr-only">{prefix}</span>}
              {title}
            </>
          }
          description={description}
        />
      </div>
      <div className="page-actions">{children}</div>
    </div>
  );
}

// pro samostatnou obrazovku obnovy, uvnitr existujiciho rozlozeni pouzij RecoveryContent.
export function RecoveryPage({ kind, title, description, homeHref, onRetry }: RecoveryPageProps) {
  const { t } = useTranslation();
  const openCommands = useContext(OpenCommands);
  return (
    <Page className="ui-recovery-page">
      <Panel surface="card" padded={false} className="ui-recovery-panel">
        <RecoveryContent kind={kind} title={title} description={description}>
          {onRetry && <RetryButton onRetry={onRetry} />}
          {homeHref && (
            <ButtonLink href={homeHref} variant={onRetry ? "secondary" : "primary"} replace>
              <LayoutDashboard aria-hidden="true" />
              {t("nav.goToOverview")}
            </ButtonLink>
          )}
          {!onRetry && openCommands && (
            <NavigationButton size="default" aria-haspopup="dialog" onClick={openCommands}>
              <Search aria-hidden="true" />
              {t("palette.open")}
            </NavigationButton>
          )}
        </RecoveryContent>
      </Panel>
    </Page>
  );
}
