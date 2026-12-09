import type { RoomDistanceModelsRead } from "@bod/api-client/types.gen";
import type { useRoomTransfers } from "../hooks/useRoomTransfers";

import {
  Button,
  Dialog,
  ErrorState,
  FormActions,
  Input,
  StepProgress,
  useConfirm,
  useTranslation,
  ValueGroup,
  ValueText,
  ViewSwitcher,
} from "@bod/core";
import { Building2, GitBranch } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { SchoolPlanEditor } from "../../floor-plans/SchoolPlanEditor";
import "../../floor-plans/styles.css";
import { useTransferSetup } from "../hooks/useTransferSetup";
import { RoomTransferBoard } from "./RoomTransferBoard";
import { TransferReview } from "./TransferReview";

export function TransferSetup({
  editor,
  initial,
  onClose,
  startRoomId,
}: {
  editor: ReturnType<typeof useRoomTransfers>;
  initial?: RoomDistanceModelsRead;
  onClose: () => void;
  startRoomId?: string;
}) {
  const { t } = useTranslation("rooms");
  const titles = [t("setup.nameTitle"), t("setup.planTitle"), t("setup.reviewTitle")];
  const formId = useId();
  const setup = useTransferSetup(editor, initial, onClose, startRoomId);
  const [view, setView] = useState(startRoomId ? "exceptions" : "plan");
  const heading = useRef<HTMLHeadingElement>(null);
  const confirm = useConfirm();
  const { stage, step, stages, save } = setup;
  useEffect(() => {
    if (stage >= 0) heading.current?.focus();
  }, [stage]);
  const close = () => {
    if (save.isPending) return;
    if (save.isSuccess) {
      onClose();
      return;
    }
    if (setup.started)
      confirm({
        title: t("setup.closeTitle"),
        description:
          setup.persisted || editor.progress.done > 0
            ? t("setup.closePartial")
            : t("setup.closeDraft"),
        confirmLabel: t("setup.closeConfirm"),
        destructive: true,
        onConfirm: onClose,
      });
    else onClose();
  };
  const inspect = (id: string) => {
    setView("exceptions");
    setup.setOriginId(id);
    setup.setStep(initial ? 0 : 1);
  };
  const total = editor.rooms.length * (editor.rooms.length - 1);
  return (
    <Dialog
      open
      title={t(initial ? "setup.editTransfers" : "setup.newTransfers")}
      onClose={close}
      busy={save.isPending}
      size="wide"
      className="transfer-setup-dialog"
    >
      <form
        id={formId}
        className="transfer-setup ui-stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (!setup.canContinue || save.isPending) return;
          if (stage === 2) save.mutate();
          else setup.setStep(step + 1);
        }}
      >
        <StepProgress steps={stages} current={step} compactOnNarrow />
        <div className="ui-stack transfer-setup-content">
          <div className={stage === 1 ? "sr-only" : undefined}>
            <h3 ref={heading} tabIndex={-1} className="transfer-step-title">
              {titles[stage]}
            </h3>
            <p className="text-sm text-(--color-muted-foreground)">
              {t(
                stage === 0
                  ? "setup.nameHint"
                  : stage === 1
                    ? "setup.planHint"
                    : "setup.reviewHint",
              )}
            </p>
          </div>
          {stage === 0 && (
            <Input
              label={t("setup.nameLabel")}
              required
              maxLength={100}
              value={setup.name}
              onChange={(event) => setup.setName(event.target.value)}
            />
          )}
          {stage === 1 && (
            <>
              <div className="transfer-setup-nav">
                <ViewSwitcher
                  label={t("setup.mode")}
                  items={[
                    { id: "plan", title: t("setup.plan"), icon: Building2 },
                    { id: "exceptions", title: t("setup.exceptions"), icon: GitBranch },
                  ]}
                  value={view}
                  onChange={setView}
                />
                <ValueGroup>
                  <ValueText
                    tone={
                      view === "plan"
                        ? setup.unplaced.length
                          ? "warning"
                          : "success"
                        : setup.missing
                          ? "warning"
                          : "success"
                    }
                  >
                    {view === "plan"
                      ? t("setup.roomProgress", {
                          placed: editor.rooms.length - setup.unplaced.length,
                          total: editor.rooms.length,
                        })
                      : t("setup.directionProgress", { placed: total - setup.missing, total })}
                  </ValueText>
                </ValueGroup>
              </div>
              {setup.localReady &&
                (view === "plan" ? (
                  <SchoolPlanEditor
                    setup={setup}
                    rooms={editor.rooms}
                    existing={!!initial && editor.connections.length > 0}
                  />
                ) : (
                  <RoomTransferBoard setup={setup} rooms={editor.rooms} />
                ))}
            </>
          )}
          {stage === 2 && (
            <TransferReview
              setup={setup}
              rooms={editor.rooms}
              saved={editor.connections}
              onInspect={inspect}
            />
          )}
          {save.isError && (
            <ErrorState
              title={t("setup.saveFailed")}
              message={t("setup.retryHint", { message: save.error.message })}
            />
          )}
          {setup.storageFailed && (
            <ErrorState
              title={t("setup.storageFailed")}
              message={t("setup.storageHint")}
              action={
                <Button variant="secondary" onClick={setup.exportPlan}>
                  {t("plan.export")}
                </Button>
              }
            />
          )}
          {save.isPending && (
            <p role="status" className="text-sm">
              {editor.mutation.isPending
                ? t("setup.savingDirections", {
                    done: editor.progress.done,
                    total: editor.progress.total,
                  })
                : t("setup.preparing")}
            </p>
          )}
        </div>
        <FormActions
          onCancel={save.isSuccess ? undefined : close}
          dirty={setup.started && !save.isSuccess}
          onBack={step > 0 && !save.isSuccess ? () => setup.setStep(step - 1) : undefined}
          backLabel={t("setup.back")}
          backDisabled={save.submittedAt > 0}
          form={formId}
          pending={save.isPending}
          disabled={!save.isSuccess && !setup.canContinue}
          onSubmit={save.isSuccess ? onClose : undefined}
          submitLabel={t(
            save.isSuccess
              ? "setup.done"
              : stage === 2
                ? save.isError
                  ? "setup.retrySave"
                  : setup.missing
                    ? "setup.saveDraft"
                    : "setup.save"
                : "setup.continue",
          )}
        />
      </form>
    </Dialog>
  );
}
