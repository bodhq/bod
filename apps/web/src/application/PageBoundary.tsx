import { ErrorState, ModuleLayout, useTranslation } from "@bod/core";
import { Component, type ReactNode } from "react";

function PageError() {
  const { t } = useTranslation();
  return (
    <ModuleLayout title={t("common.error")} showTitle>
      <ErrorState onRetry={() => window.location.reload()} />
    </ModuleLayout>
  );
}

export class PageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <PageError /> : this.props.children;
  }
}
