import type { RoomDistanceModelsRead } from "@bod/api-client/types.gen";
import type { useRoomTransfers } from "../hooks/useRoomTransfers";

import {
  Button,
  ErrorState,
  FormActions,
  Input,
  Panel,
  PanelHeader,
  resetPageScroll,
  StepProgress,
  SupportingText,
  useConfirm,
  useTranslation,
  ValueText,
  ViewSwitcher,
} from "@bod/core";
import { GitBranch, List, Map as MapIcon, Route } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import "../../floor-plans/styles.css";
import { SchoolPlanEditor } from "../../floor-plans/views/SchoolPlanEditor";
import { useTransferSetup } from "../hooks/useTransferSetup";
import { RoomTransferBoard } from "./RoomTransferBoard";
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
  const titles = [t("setup.nameTitle"), t("setup.planTitle"), t("setup.reviewTitle")];
  const formId = useId();
  const setup = useTransferSetup(editor, initial, onClose, startRoomId, !startTarget);
  const [view, setView] = useState(startRoomId ? "exceptions" : "map");
  const [picked, setPicked] = useState<string[]>(startTarget ? [startTarget] : []);
  const heading = useRef<HTMLHeadingElement>(null);
  const confirm = useConfirm();
  const { stage, step, stages, save } = setup;
  const pendingCost = stage === 1 && view === "exceptions" && picked.length > 0;
  useEffect(() => {
    if (stage >= 0) {
      heading.current?.focus({ preventScroll: true });
      resetPageScroll(heading.current);
    }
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
    setPicked([]);
    setView("exceptions");
    setup.setOriginId(id);
    setup.setStep(initial ? 0 : 1);
  };
  const total = editor.rooms.length * (editor.rooms.length - 1);
  return (
    <Panel className="ui-stack transfer-studio" data-compact="true">
      <PanelHeader
        variant="page"
        title={initial?.name ?? t("setup.newTransfers")}
        actions={
          stage === 1 ? (
            <ValueText
              tone={
                (view === "exceptions" ? setup.missing : setup.unplaced.length)
                  ? "warning"
                  : "neutral"
              }
            >
              {view === "exceptions"
                ? t("setup.directionProgress", { placed: total - setup.missing, total })
                : t("setup.roomProgress", {
                    placed: editor.rooms.length - setup.unplaced.length,
                    total: editor.rooms.length,
                  })}
            </ValueText>
          ) : undefined
        }
      />
      <form
        id={formId}
        className="transfer-setup ui-stack"
        data-compact="true"
        onSubmit={(event) => {
          event.preventDefault();
          if (!setup.canContinue || save.isPending || pendingCost) return;
          if (stage === 2) save.mutate();
          else setup.setStep(step + 1);
        }}
      >
        <StepProgress steps={stages} current={step} compactOnNarrow />
        <div className="ui-stack transfer-setup-content" data-compact="true">
          <div className={stage === 1 ? "sr-only" : undefined}>
            <h3 ref={heading} tabIndex={-1} className="transfer-step-title">
              {titles[stage]}
            </h3>
            <SupportingText>
              {t(
                stage === 0
                  ? "setup.nameHint"
                  : stage === 1
                    ? "setup.planHint"
                    : "setup.reviewHint",
              )}
            </SupportingText>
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
                    { id: "map", title: t("plan.map"), icon: MapIcon },
                    { id: "list", title: t("plan.list"), icon: List },
                    { id: "links", title: t("plan.links"), icon: Route },
                    { id: "exceptions", title: t("setup.exceptions"), icon: GitBranch },
                  ]}
                  value={view}
                  onChange={(value) => {
                    if (value !== view) setPicked([]);
                    setView(value);
                  }}
                />
              </div>
              {setup.localReady &&
                (view !== "exceptions" ? (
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
          {stage === 2 && (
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
          status={pendingCost ? <span role="status">{t("board.pendingCost")}</span> : undefined}
          disabled={pendingCost || (!save.isSuccess && !setup.canContinue)}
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
    </Panel>
  );
}
