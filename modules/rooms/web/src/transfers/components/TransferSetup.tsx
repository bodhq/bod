import type { RoomDistanceModelsRead } from "@bod/api-client/types.gen";
import type { useRoomTransfers } from "../hooks/useRoomTransfers";

import {
  Button,
  Dialog,
  ErrorState,
  FormActions,
  Input,
  SupportingText,
  useConfirm,
  useTranslation,
  ValueText,
  ViewSwitcher,
} from "@bod/core";
import { GitBranch, Grid3X3, List, Map as MapIcon, Route } from "lucide-react";
import { useId, useState } from "react";

import "../../floor-plans/styles.css";
import { SchoolPlanEditor } from "../../floor-plans/views/SchoolPlanEditor";
import { roomLimits } from "../../workspace/limits";
import { useTransferSetup } from "../hooks/useTransferSetup";
import { RoomTransferBoard } from "./RoomTransferBoard";
import { TransferMatrix } from "./TransferMatrix";
import { TransferReview } from "./TransferReview";

export function TransferSetup({
  editor,
  initial,
  onClose,
  startRoomId,
  startTarget,
}: {
  editor: ReturnType<typeof useRoomTransfers>;
  initial?: RoomDistanceModelsRead;
  onClose: () => void;
  startRoomId?: string;
  startTarget?: string;
}) {
  const { t } = useTranslation("rooms");

  const formId = useId();
  const setup = useTransferSetup(editor, initial, onClose, startRoomId, !startTarget);
  const [view, setView] = useState(
    startTarget && !initial ? "matrix" : startRoomId ? "exceptions" : "map",
  );
  const [picked, setPicked] = useState<string[]>(startTarget ? [startTarget] : []);

  const confirm = useConfirm();
  const { step, stages, save } = setup;
  const pendingCost = step === 0 && view === "exceptions" && picked.length > 0;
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
    setPicked([]);
    setView("exceptions");
    setup.setOriginId(id);
    setup.setStep(0);
  };
  const total = editor.rooms.length * (editor.rooms.length - 1);
  return (
    <Dialog
      open
      size="workspace"
      title={initial?.name ?? t("setup.newTransfers")}
      description={t("matrix.step", { step: step + 1, name: stages[step] ?? t("setup.plan") })}
      busy={save.isPending}
      onClose={close}
      contentKey={step}
      initialFocus="title"
    >
      <form
        id={formId}
        className="transfer-setup ui-stack"
        data-compact="true"
        onSubmit={(event) => {
          event.preventDefault();
          if (!setup.canContinue || save.isPending || pendingCost) return;
          if (step === 1) save.mutate();
          else setup.setStep(step + 1);
        }}
      >
        <div className="ui-stack transfer-setup-content" data-compact="true">
          {step === 1 && (
            <>
              <h3 className="transfer-step-title">{t("setup.reviewTitle")}</h3>
              <SupportingText>{t("setup.reviewHint")}</SupportingText>
              {!initial && (
                <Input
                  label={t("setup.nameLabel")}
                  required
                  maxLength={roomLimits.modelName}
                  disabled={save.isPending || save.isSuccess || setup.persisted}
                  value={setup.name}
                  onChange={(event) => setup.setName(event.target.value)}
                />
              )}
            </>
          )}
          {step === 0 && (
            <>
              <div className="transfer-setup-nav">
                <ViewSwitcher
                  label={t("setup.mode")}
                  items={[
                    { id: "map", title: t("plan.map"), icon: MapIcon },
                    { id: "matrix", title: t("matrix.title"), icon: Grid3X3 },
                    { id: "list", title: t("plan.list"), icon: List },
                    { id: "links", title: t("plan.links"), icon: Route },
                    { id: "exceptions", title: t("setup.exceptions"), icon: GitBranch },
                  ]}
                  value={view}
                  onChange={(value) => {
                    if (value !== view) setPicked([]);
                    if (value === "matrix" && value !== view) setup.setBoth(false);
                    setView(value);
                  }}
                />
                <ValueText
                  tone={
                    (
                      view === "exceptions" || view === "matrix"
                        ? setup.missing
                        : setup.unplaced.length
                    )
                      ? "warning"
                      : "neutral"
                  }
                >
                  {view === "exceptions" || view === "matrix"
                    ? t("setup.directionProgress", { placed: total - setup.missing, total })
                    : t("setup.roomProgress", {
                        placed: editor.rooms.length - setup.unplaced.length,
                        total: editor.rooms.length,
                      })}
                </ValueText>
              </div>
              {setup.localReady &&
                (view === "matrix" ? (
                  <TransferMatrix
                    initialTarget={picked[0]}
                    rooms={editor.rooms}
                    connections={setup.effective}
                    setup={setup}
                    onEdit={(from, to) => {
                      inspect(from);
                      setPicked([to]);
                    }}
                  />
                ) : view !== "exceptions" ? (
                  <SchoolPlanEditor view={view} setup={setup} rooms={editor.rooms} />
                ) : (
                  <RoomTransferBoard
                    selected={picked}
                    setSelected={setPicked}
                    setup={setup}
                    rooms={editor.rooms}
                  />
                ))}
            </>
          )}
          {step === 1 && (
            <TransferReview
              setup={setup}
              rooms={editor.rooms}
              saved={initial ? editor.connections : []}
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
        </div>
        <FormActions
          onCancel={save.isSuccess ? undefined : close}
          dirty={setup.started && !save.isSuccess}
          onBack={step > 0 && !save.isSuccess ? () => setup.setStep(step - 1) : undefined}
          backLabel={t("setup.back")}
          backDisabled={save.submittedAt > 0}
          form={formId}
          pending={save.isPending}
          status={
            save.isPending ? (
              <p role="status" className="text-sm">
                {editor.mutation.isPending
                  ? t("setup.savingDirections", {
                      done: editor.progress.done,
                      total: editor.progress.total,
                    })
                  : t("setup.preparing")}
              </p>
            ) : pendingCost ? (
              <span role="status">{t("board.pendingCost")}</span>
            ) : undefined
          }
          disabled={pendingCost || (!save.isSuccess && !setup.canContinue)}
          onSubmit={save.isSuccess ? onClose : undefined}
          submitLabel={t(
            save.isSuccess
              ? "setup.done"
              : step === 1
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
