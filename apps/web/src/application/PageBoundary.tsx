import { RecoveryPage, useTranslation } from "@bod/core";
import { Component, type ReactNode } from "react";

function PageError({ route }: { route: string }) {
  const { t } = useTranslation();
  return (
    <RecoveryPage
      kind="render"
      title={t("common.renderError")}
      description={t("common.renderHelp")}
      homeHref={route === "/app" ? undefined : "/app"}
      onRetry={() => window.location.reload()}
    />
  );
}

export class PageBoundary extends Component<
  { children: ReactNode; route: string },
  { failed: boolean; route: string }
> {
  state = { failed: false, route: this.props.route };

  static getDerivedStateFromProps({ route }: { route: string }, state: { route: string }) {
    return route === state.route ? null : { route, failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <PageError route={this.props.route} /> : this.props.children;
  }
}
