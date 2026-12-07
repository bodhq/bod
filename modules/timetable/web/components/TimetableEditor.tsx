import type { Row, RowAction } from "@bod/core";

import {
  Badge,
  BadgeGroup,
  Button,
  Checkbox,
  EmptyState,
  ErrorState,
  LoadingState,
  Panel,
  PanelHeader,
  PanelToolbar,
  patchRow,
  RecordDialog,
  RowActions,
  request,
  resourcePath,
  rowLabel,
  Select,
  WorkflowDialog,
} from "@bod/core";

import { useTimetableStudio } from "../hooks/useTimetableStudio";
import { PlacementDialog } from "./PlacementDialog";
import { PlacementInspector } from "./PlacementInspector";
import { PublicationChecks } from "./PublicationChecks";
import { TeachingBacklog } from "./TeachingBacklog";
import { TimetableCanvas } from "./TimetableCanvas";

export function TimetableEditor({
  planId,
  version: initialVersion,
  onSelectVersion,
  mode = "edit",
  onReview,
  onEdit,
  onPrepare,
}: {
  planId: string;
  version: Row;
  onSelectVersion?: (version: Row) => void;
  mode?: "edit" | "review";
  onReview?: () => void;
  onEdit?: () => void;
  onPrepare?: (step: string) => void;
}) {
  const studio = useTimetableStudio({
    planId,
    version: initialVersion,
    diagnosticsEnabled: mode === "review",
  });
  const {
    data,
    version,
    planning,
    getResource,
    workflows,
    resource,
    can,
    refresh,
    editingVersion,
    setEditingVersion,
    weekend,
    setWeekend,
    setWeekId,
    groupId,
    setGroupId,
    teacherId,
    setTeacherId,
    setAssignmentId,
    preferredTime,
    editor,
    setEditor,
    moving,
    setMoving,
    workflowId,
    setWorkflowId,
    showChecks,
    writable,
    weeks,
    week,
    assignments,
    entries,
    slots,
    context,
    name,
    subject,
    label,
    groups,
    teachers,
    selected,
    conflicts,
    remaining,
    excess,
    unset,
    publish,
  } = studio;
  if (data.loading)
    return <LoadingState layout="canvas">Připravuji pracovní plochu rozvrhu…</LoadingState>;
  if (data.error) return <ErrorState error={data.error} onRetry={data.retry} />;
  const workflow = workflows.find((row) => row.id === workflowId);
  const versionActions: RowAction[] = [
    ...(writable ? [{ label: "Nastavení návrhu", onClick: () => setEditingVersion(true) }] : []),
    ...["clone", ...(version.status === "published" ? ["close"] : [])].flatMap((id) => {
      const action = workflows.find((row) => row.id === id);
      return action && can(action.permission)
        ? [
            {
              label: action.title,
              tone: typeof action.tone === "function" ? action.tone(version) : action.tone,
              onClick: () => setWorkflowId(id),
            },
          ]
        : [];
    }),
  ];
  return (
    <section className="min-w-0 space-y-3">
      <Panel className="ui-stack">
        <PanelHeader
          title={mode === "review" ? "Kontrola rozvrhu" : rowLabel(version)}
          eyebrow={
            mode === "review" ? rowLabel(version) : writable ? "Pracovní návrh" : "Pouze ke čtení"
          }
          actions={
            <div className="flex flex-wrap gap-2">
              {mode === "edit" && versionActions[0] && (
                <RowActions
                  label={rowLabel(version)}
                  primary={versionActions[0]}
                  actions={versionActions.slice(1)}
                />
              )}
              {mode === "edit" && onReview && (
                <Button onClick={onReview}>Přejít ke kontrole</Button>
              )}
            </div>
          }
        />
        <BadgeGroup>
          <Badge>
            {entries.filter((row) => row.cycle_week_id === week?.id).length} umístěných hodin
          </Badge>
          <Badge>{remaining} zbývá podle úvazků</Badge>
          {!!excess && <Badge tone="warning">{excess} hodin navíc</Badge>}
          {!!unset && <Badge tone="warning">{unset} úvazků bez počtu</Badge>}
          <Badge tone={conflicts.length ? "warning" : undefined}>
            {conflicts.length} hodin s nálezem
          </Badge>
        </BadgeGroup>
        <PanelToolbar>
          <div className="timetable-toolbar">
            <Select
              aria-label="Týden cyklu"
              fieldWidth="short"
              value={String(week?.id ?? "")}
              onValueChange={(value) => {
                setWeekId(value);
                setMoving(null);
              }}
            >
              {!weeks.length && <option value="">Nejprve nastavte cyklus</option>}
              {weeks.map((row) => (
                <option key={String(row.id)} value={String(row.id)}>
                  {String(row.code)}
                  {row.name ? `, ${row.name}` : ""}
                </option>
              ))}
            </Select>
            {mode === "edit" && (
              <>
                <Select
                  aria-label="Zobrazit skupinu"
                  fieldWidth="short"
                  value={groupId}
                  onValueChange={(value) => {
                    setGroupId(value);
                    setAssignmentId("");
                    setMoving(null);
                  }}
                >
                  <option value="">Všechny skupiny</option>
                  {groups.map((id) => (
                    <option key={id} value={id}>
                      {name(id, "teaching_groups", "Skupina")}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label="Zobrazit učitele"
                  fieldWidth="short"
                  value={teacherId}
                  onValueChange={(value) => {
                    setTeacherId(value);
                    setAssignmentId("");
                    setMoving(null);
                  }}
                >
                  <option value="">Všichni vyučující</option>
                  {teachers.map((id) => (
                    <option key={id} value={id}>
                      {name(id, "users", "Vyučující")}
                    </option>
                  ))}
                </Select>
                <Checkbox
                  label="Víkend"
                  checked={weekend}
                  onChange={(event) => setWeekend(event.target.checked)}
                />
                <p className="ml-auto pb-2 text-xs text-(--color-muted-foreground)">
                  Změny se ukládají do pracovního návrhu.
                </p>
              </>
            )}
          </div>
        </PanelToolbar>
      </Panel>
      {planning.errors.length > 0 && (
        <ErrorState
          title="Část podkladů se nepodařilo načíst"
          message="Kontrola skupin nebo učeben je neúplná."
          onRetry={planning.retry}
        />
      )}
      {!planning.membershipAvailable && (
        <Panel as="div">
          <p className="text-xs text-(--color-warning)">
            Překryvy žáků mezi skupinami{" "}
            {planning.loading ? "se načítají" : "nejsou ověřené — chybí přístup k jejich složení"}.
            Stejné skupiny, učitele a obsazené učebny kontrolujeme samostatně.
          </p>
        </Panel>
      )}
      {(mode === "review" || showChecks) && (
        <PublicationChecks
          onPrepare={onPrepare}
          model={studio}
          onLocate={onEdit}
          dismissible={mode !== "review"}
        />
      )}
      {mode === "review" ? (
        <div className="form-actions">
          {onEdit && (
            <Button variant="secondary" onClick={onEdit}>
              Zpět na plátno
            </Button>
          )}
          {writable && can("timetable.publish") && (
            <Button
              tone="success"
              isLoading={studio.publication.isFetching}
              disabled={!studio.publicationReady}
              onClick={publish}
            >
              Ověřit celý návrh a publikovat
            </Button>
          )}
        </div>
      ) : !week || !slots.length ? (
        <EmptyState title={!week ? "Chybí týdny cyklu" : "Chybí vyučovací hodiny zvonění"}>
          Doplňte cyklus a zvonění v podkladech. Potom můžete začít rozmísťovat výuku.
          {onPrepare && (
            <Button variant="secondary" onClick={() => onPrepare(!week ? "cycle" : "setup")}>
              Doplnit {!week ? "cyklus" : "zvonění"}
            </Button>
          )}
        </EmptyState>
      ) : (
        <div className={`planner-workbench ${!writable ? "planner-workbench-readonly" : ""}`}>
          {writable && <TeachingBacklog model={studio} />}
          <div className="planner-canvas min-w-0 space-y-3">
            <TimetableCanvas
              model={studio}
              toolbar={
                <div className="ui-stack w-full">
                  {" "}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs text-(--color-muted-foreground)">
                        {moving
                          ? "Vyberte nové místo pro přesun."
                          : selected
                            ? `Umísťujete: ${label(selected)}`
                            : "Vyberte výuku ze zásobníku nebo otevřete hodinu."}
                      </p>
                    </div>
                    <BadgeGroup>
                      <Badge variant="plain" tone="success">
                        Bez nálezu
                      </Badge>
                      <Badge variant="plain" tone="warning">
                        Doporučení
                      </Badge>
                      <Badge variant="plain" tone="danger">
                        Kolize
                      </Badge>
                    </BadgeGroup>
                  </div>
                  {moving && (
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-(--color-primary)/10 p-3 text-sm">
                      <span>Přesouváte {selected ? subject(selected) : "hodinu"}</span>
                      <Button variant="secondary" size="sm" onClick={() => setMoving(null)}>
                        Zrušit přesun
                      </Button>
                    </div>
                  )}
                </div>
              }
            />
          </div>
          <PlacementInspector model={studio} />
        </div>
      )}
      {editor && (
        <PlacementDialog
          key={`${editor.existing?.id}:${editor.initial.day_of_week}:${editor.initial.time_slot_id}`}
          initial={editor.initial}
          existing={editor.existing}
          assignments={assignments}
          entries={entries}
          context={context}
          roomsAvailable={planning.available("rooms")}
          label={label}
          preferredTime={preferredTime}
          onClose={() => setEditor(null)}
          onSave={async (values) => {
            if (editor.existing && resource.parsePatch)
              await patchRow(
                resource,
                editor.existing,
                Object.fromEntries(
                  Object.entries(values).filter(([key]) => resource.patchFields.includes(key)),
                ),
              );
            else await request("POST", resource.path, { body: resource.parseCreate(values) });
            await refresh();
            setEditor(null);
            setMoving(null);
          }}
        />
      )}
      {editingVersion && (
        <RecordDialog
          title="Nastavení návrhu"
          editing
          initial={version}
          fields={getResource("timetable_versions").fields.filter(
            (field) =>
              getResource("timetable_versions").patchFields.includes(field.name) &&
              !["status", "teaching_plan_id", "based_on_version_id"].includes(field.name),
          )}
          onClose={() => setEditingVersion(false)}
          onSave={async (body) => {
            const versions = getResource("timetable_versions");
            if (!versions.parsePatch) return;
            await request("PATCH", resourcePath(versions, version), {
              body: versions.parsePatch(body),
            });
            await refresh();
            setEditingVersion(false);
          }}
        />
      )}
      {workflow && (
        <WorkflowDialog
          workflow={workflow}
          row={version}
          onClose={() => setWorkflowId("")}
          onComplete={(result) => {
            if (workflowId === "clone" && result && typeof result === "object")
              onSelectVersion?.(result as Row);
          }}
        />
      )}
    </section>
  );
}
