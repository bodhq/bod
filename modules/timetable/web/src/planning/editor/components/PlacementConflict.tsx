import type { useTimetableStudio } from "../hooks/useTimetableStudio";

import { DetailList, Dialog, ErrorState, FormActions, useTranslation } from "@bod/core";

import { usePlacementConflict } from "../hooks/usePlacementConflict";
import { PlacementTerms } from "./PlacementTerms";

export function PlacementConflict({
  model,
  revision,
  onClose,
}: {
  model: ReturnType<typeof useTimetableStudio>;
  revision: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("timetable");
  const { reload, refreshed, current, removed, proposal } = usePlacementConflict(model, revision);
  const close = () => {
    model.clearSelection();
    onClose();
  };
  return (
    <Dialog open title={t("review.conflict")} onClose={close} busy={reload.isPending}>
      <div className="ui-stack">
        <p role="status">
          {t(
            !refreshed
              ? "review.reloadHint"
              : proposal
                ? "review.recheck"
                : removed
                  ? "review.removed"
                  : current?.is_locked
                    ? "placement.blockLocked"
                    : "review.chooseAgain",
          )}
        </p>
        {proposal && (
          <DetailList
            items={[
              {
                key: "current",
                label: t("review.current"),
                value: <PlacementTerms model={model} rows={current ? [current] : []} />,
              },
              {
                key: "proposal",
                label: t("review.proposal"),
                value: <PlacementTerms model={model} rows={[proposal]} />,
              },
            ]}
          />
        )}
        {reload.isError && <ErrorState error={reload.error} />}
        <FormActions
          pending={reload.isPending}
          onCancel={refreshed && !proposal ? undefined : close}
          submitLabel={t(
            !refreshed
              ? "commands.reload"
              : proposal
                ? "review.editPlacement"
                : "review.backToPlan",
          )}
          onSubmit={() => {
            if (!refreshed) return reload.mutate();
            close();
            if (proposal) model.setEditor({ initial: proposal, existing: current });
          }}
        />
      </div>
    </Dialog>
  );
}
