import { ErrorState, NavigationButton, Panel, useTranslation } from "@bod/core";

// pri selhani zive aktivity, pri cekani ponech prubezny stav.
export function LiveFailure({
  error,
  onRetry,
  onClose,
}: {
  error: unknown;
  onRetry: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  return (
    <Panel className="ui-stack">
      <ErrorState error={error} onRetry={onRetry} />
      <div className="page-actions">
        <NavigationButton size="default" onClick={onClose}>
          {t("back")}
        </NavigationButton>
      </div>
    </Panel>
  );
}
