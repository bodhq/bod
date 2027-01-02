import {
  Button,
  ButtonLink,
  EmptyState,
  ErrorState,
  LoadingState,
  i18n as moduleI18n,
  Panel,
  PanelHeader,
  PanelToolbar,
  Select,
  SupportingText,
  useAuthStore,
  useTranslation as useModuleTranslation,
  ValueText,
} from "@bod/core";
import { ArrowRight, Map as MapIcon, Pencil, Plus } from "lucide-react";
import { useMemo, useState } from "react";

import { compileSchoolPlan, schoolPlanFromLayouts } from "../../floor-plans/school-plan";
import { useRoomTransfers } from "../hooks/useRoomTransfers";
import "../styles.css";
import { projectTransfers, transferCoverage } from "../transfer-draft";
import { DistanceModelDialog } from "./DistanceModelDialog";
import { TransferOverview } from "./TransferCoverage";
import { TransferDetails } from "./TransferDetails";
import { TransferMatrix } from "./TransferMatrix";
import { TransferSetup } from "./TransferSetup";

type SetupMode = "new" | "existing" | null;

export function RoomTransfers({ overview }: { overview: boolean }) {
  const [setup, setSetup] = useState<SetupMode>(null);
  useModuleTranslation("rooms");
  const editor = useRoomTransfers();
  const sessionVersion = useAuthStore((state) => state.sessionVersion);

  const [rename, setRename] = useState(false);
  const [startTarget, setStartTarget] = useState<string>();
  const [startRoomId, setStartRoomId] = useState<string>();
  const { model, rooms, models, locked, mutation } = editor;
  const preview = useMemo(() => {
    if (model || editor.loading || editor.error || !editor.allowed || rooms.length < 2) return [];
    const plan = schoolPlanFromLayouts(editor.buildingLayouts);
    return projectTransfers("draft", [], compileSchoolPlan(plan, "draft", [], false));
  }, [editor.buildingLayouts, model, editor.loading, editor.error, editor.allowed, rooms.length]);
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
          <ButtonLink variant="primary" href="/app/rooms?evidence=rooms">
            {moduleI18n.t("rooms:copy.openRooms")}
            <ArrowRight size={16} />
          </ButtonLink>
        }
      />
    );
  const ids = new Set(rooms.map((room) => room.id));
  const connections = editor.connections.filter(
    (edge) => ids.has(edge.from_room_id) && ids.has(edge.to_room_id),
  );
  const possible = rooms.length * (rooms.length - 1);
  const missing = Math.max(0, possible - connections.length);

  const openSetup = (mode: "new" | "existing", id?: string, target?: string) => {
    setStartTarget(target);
    setStartRoomId(id);
    setSetup(mode);
  };
  return (
    <Panel
      className="ui-stack transfer-studio"
      aria-label={moduleI18n.t("rooms:copy.visualTransferEditor")}
    >
      <PanelHeader
        variant="page"
        title={
          model?.name ??
          moduleI18n.t(overview ? "rooms:copy.roomTransfers" : "rooms:verified.relative")
        }
        description={moduleI18n.t("rooms:routes.relativeHint")}
      />
      {!model ? (
        <Panel surface="card" stack>
          <PanelHeader
            title={moduleI18n.t("rooms:matrix.preview", { count: preview.length, total: possible })}
            description={moduleI18n.t(overview ? "rooms:matrix.previewHint" : "rooms:matrix.hint")}
          />
          <PanelToolbar align="end">
            {overview && (
              <ButtonLink
                variant="secondary"
                href="/app/rooms?evidence=room_distance_models&transferView=times"
              >
                {moduleI18n.t("rooms:verified.title")}
              </ButtonLink>
            )}
            <Button onClick={() => openSetup("new")}>
              <MapIcon aria-hidden="true" />
              {moduleI18n.t("rooms:copy.setUpTransfers")}
            </Button>
          </PanelToolbar>
          <TransferMatrix
            rooms={rooms}
            connections={preview}
            onEdit={(from, to) => openSetup("new", from, to)}
          />
        </Panel>
      ) : (
        <>
          <PanelToolbar>
            {models.length > 1 ? (
              <Select
                label={moduleI18n.t("rooms:copy.transferSettings")}
                value={model.id}
                onValueChange={(value) => editor.chooseModel(value)}
                disabled={mutation.isPending}
              >
                {models.map((item) => (
                  <option
                    data-category={moduleI18n.t(
                      item.frozen_at ? "rooms:copy.lockedModels" : "rooms:copy.openModels",
                    )}
                    key={item.id}
                    value={item.id}
                  >
                    {item.name}
                    {item.frozen_at ? moduleI18n.t("rooms:copy.locked") : ""}
                  </option>
                ))}
              </Select>
            ) : null}
            <ValueText tone={missing ? "warning" : "neutral"}>
              {moduleI18n.t("rooms:copy.ofDirectionsConfigured", {
                value0: connections.length,
                value1: possible,
              })}
            </ValueText>
            <div className="ui-field-actions">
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
              {!locked && (
                <Button onClick={() => openSetup("existing")}>
                  <MapIcon aria-hidden="true" />
                  {moduleI18n.t("rooms:plan.inspect")}
                </Button>
              )}
            </div>
          </PanelToolbar>
          {overview ? (
            <TransferOverview
              key={model.id}
              coverage={transferCoverage(rooms, connections)}
              onSelect={locked ? undefined : (id) => openSetup("existing", id)}
            />
          ) : (
            <TransferDetails
              key={model.id}
              rooms={rooms}
              connections={connections}
              coverage={transferCoverage(rooms, connections)}
              onEdit={locked ? undefined : (id, target) => openSetup("existing", id, target)}
            />
          )}
          {locked && (
            <SupportingText>
              {moduleI18n.t("rooms:copy.theseSettingsAreLockedCreateNewSettings")}
            </SupportingText>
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
          startTarget={startTarget}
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
