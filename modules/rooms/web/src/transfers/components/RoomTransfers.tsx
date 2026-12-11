import {
  Badge,
  Button,
  DisclosureSummary,
  EmptyState,
  ErrorState,
  Link,
  LoadingState,
  i18n as moduleI18n,
  Panel,
  PanelHeader,
  Select,
  useAuthStore,
  useTranslation as useModuleTranslation,
} from "@bod/core";
import { ArrowRight, LockKeyhole, Map as MapIcon, Pencil, Plus } from "lucide-react";
import { useState } from "react";

import { directionCount, roomCount } from "../connections";
import { useRoomTransfers } from "../hooks/useRoomTransfers";
import "../styles.css";
import { transferCoverage } from "../transfer-draft";
import { DistanceModelDialog } from "./DistanceModelDialog";
import { TransferCoverage, TransferLegend } from "./TransferCoverage";
import { TransferDetails } from "./TransferDetails";
import { TransferSetup } from "./TransferSetup";

export function RoomTransfers() {
  useModuleTranslation("rooms");
  const editor = useRoomTransfers();
  const sessionVersion = useAuthStore((state) => state.sessionVersion);
  const [setup, setSetup] = useState<"new" | "existing" | null>(null);
  const [rename, setRename] = useState(false);
  const [startRoomId, setStartRoomId] = useState<string>();
  const { model, rooms, models, locked, mutation } = editor;
  if (!editor.allowed)
    return <EmptyState title={moduleI18n.t("rooms:copy.youDoNotHavePermissionToManage")} />;
  if (editor.loading)
    return <LoadingState>{moduleI18n.t("rooms:copy.loadingRoomsAndTransfers")}</LoadingState>;
  if (editor.error)
    return (
      <ErrorState
        title={moduleI18n.t("rooms:copy.couldNotLoadRoomTransfers")}
        error={editor.error}
        onRetry={editor.retry}
      />
    );
  if (rooms.length < 2)
    return (
      <EmptyState
        title={moduleI18n.t("rooms:copy.addAtLeastTwoRoomsFirst")}
        description={moduleI18n.t("rooms:copy.weWillThenGuideYouThroughSetting")}
        action={
          <Link href="/app/rooms?evidence=rooms" className="nav-link">
            {moduleI18n.t("rooms:copy.openRooms")}
            <ArrowRight size={16} />
          </Link>
        }
      />
    );
  const ids = new Set(rooms.map((room) => room.id));
  const connections = editor.connections.filter(
    (edge) => ids.has(edge.from_room_id) && ids.has(edge.to_room_id),
  );
  const possible = rooms.length * (rooms.length - 1);
  const missing = Math.max(0, possible - connections.length);
  const coverage = transferCoverage(rooms, connections);
  const openSetup = (mode: "new" | "existing", id?: string) => {
    setStartRoomId(id);
    setSetup(mode);
  };
  return (
    <Panel
      className="ui-stack transfer-studio"
      aria-label={moduleI18n.t("rooms:copy.visualTransferEditor")}
    >
      <PanelHeader title={moduleI18n.t("rooms:copy.roomTransfers")} />
      {!model ? (
        <EmptyState
          icon={<MapIcon size={28} />}
          title={moduleI18n.t("rooms:copy.buildTheSchoolPlan")}
          description={moduleI18n.t("rooms:copy.placeRoomsInBuildingsAndFloorsArea")}
          action={
            <Button onClick={() => openSetup("new")}>
              {moduleI18n.t("rooms:copy.setUpTransfers")}
            </Button>
          }
        />
      ) : (
        <>
          <div className="transfer-model-bar">
            {models.length > 1 ? (
              <Select
                label={moduleI18n.t("rooms:copy.transferSettings")}
                value={model.id}
                onValueChange={(value) => editor.chooseModel(value)}
                disabled={mutation.isPending}
              >
                {models.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.frozen_at ? moduleI18n.t("rooms:copy.locked") : ""}
                  </option>
                ))}
              </Select>
            ) : (
              <PanelHeader level="h3" title={model.name} />
            )}
            <div className="page-actions transfer-model-actions">
              {!locked && (
                <Button
                  variant="secondary"
                  disabled={mutation.isPending}
                  onClick={() => setRename(true)}
                >
                  <Pencil size={16} /> {moduleI18n.t("rooms:copy.rename")}
                </Button>
              )}
              <Button
                variant="secondary"
                disabled={mutation.isPending}
                onClick={() => openSetup("new")}
              >
                <Plus size={16} /> {moduleI18n.t("rooms:copy.newSettings")}
              </Button>
            </div>
          </div>
          <div className="ui-stack">
            <div className="ui-stack">
              <div>
                <p className="ui-eyebrow">
                  {locked
                    ? moduleI18n.t("rooms:copy.lockedSettings")
                    : missing
                      ? moduleI18n.t("rooms:copy.draftTransfers")
                      : moduleI18n.t("rooms:copy.allDirectionsAreFilledIn")}
                </p>
                <PanelHeader
                  level="h3"
                  title={moduleI18n.t("rooms:copy.ofDirectionsConfigured", {
                    value0: connections.length,
                    value1: possible,
                  })}
                />
                <p className="text-sm text-(--color-muted-foreground)">
                  {roomCount(rooms.length)}
                  {"."}{" "}
                  {missing
                    ? moduleI18n.t("rooms:copy.stillNeedConfiguringAnUnknownTransferDoes", {
                        value0: directionCount(missing),
                      })
                    : moduleI18n.t("rooms:copy.adjustMoreDifficultTransfersIndividually")}
                </p>
              </div>
              {locked ? (
                <Badge>
                  <LockKeyhole size={14} /> {moduleI18n.t("rooms:copy.readOnly")}
                </Badge>
              ) : (
                <Button className="self-start" onClick={() => openSetup("existing")}>
                  {connections.length
                    ? moduleI18n.t("rooms:copy.editTransfers")
                    : moduleI18n.t("rooms:copy.completeTransfers")}{" "}
                  <ArrowRight size={16} />
                </Button>
              )}
            </div>
            <TransferLegend />
            <TransferCoverage
              coverage={[...coverage]
                .sort((a, b) => b.counts.missing - a.counts.missing)
                .slice(0, 6)}
              onSelect={locked ? undefined : (id) => openSetup("existing", id)}
            />
            <p className="text-xs text-(--color-muted-foreground)">
              {moduleI18n.t("rooms:copy.eachStripShowsTransferDifficultyFromThat")}
              {rooms.length > 6 &&
                moduleI18n.t("rooms:copy.showing6OfRoomsWithMissingTransfers", {
                  value0: rooms.length,
                })}
            </p>
          </div>
          <details className="transfer-individual" key={model.id}>
            <DisclosureSummary tabIndex={0}>
              {moduleI18n.t("rooms:copy.viewSavedTransfers")}
            </DisclosureSummary>
            <TransferDetails
              rooms={rooms}
              connections={connections}
              onEdit={locked ? undefined : (id) => openSetup("existing", id)}
            />
          </details>
          {locked && (
            <p className="text-sm text-(--color-muted-foreground)">
              {moduleI18n.t("rooms:copy.theseSettingsAreLockedCreateNewSettings")}
            </p>
          )}
          {locked && mutation.isError && (
            <ErrorState
              title={moduleI18n.t("rooms:copy.changesCouldNotBeCompleted")}
              error={mutation.error}
            />
          )}
          {editor.notice && (
            <p role="status" className="text-sm text-(--color-success)">
              {editor.notice}
            </p>
          )}
        </>
      )}
      {setup && (
        <TransferSetup
          key={`${sessionVersion}:${setup}:${setup === "existing" ? model?.id : "new"}`}
          editor={editor}
          initial={setup === "existing" ? model : undefined}
          onClose={() => setSetup(null)}
          startRoomId={startRoomId}
        />
      )}
      {rename && model && (
        <DistanceModelDialog
          initial={model}
          onSave={editor.saveModel}
          onClose={() => setRename(false)}
        />
      )}
    </Panel>
  );
}
