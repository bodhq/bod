import {
  Button,
  CancelButton,
  Checkbox,
  ChoiceGroup,
  EmptyState,
  ErrorState,
  GroupCheckbox,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  ProgressMeter,
  SelectionButton,
  usePermissions,
  useTranslation,
  ValueText,
} from "@bod/core";
import { ListChecks, Pencil, Plus } from "lucide-react";

import { RouteDirectory } from "../../components/RouteDirectory";
import { TransferTimeEditor } from "../components/TransferTimeEditor";
import { useTransferDirectory, useTravelDuration } from "../hooks/useTransferDirectory";
import "../routes.css";

export function TransferTimes() {
  const { t } = useTranslation("rooms");
  const allowed = usePermissions()("rooms.manage");
  return allowed ? (
    <TransferDirectory />
  ) : (
    <Panel>
      <EmptyState title={t("verified.noAccess")} />
    </Panel>
  );
}

function TransferDirectory() {
  const { t } = useTranslation("rooms");
  const m = useTransferDirectory();
  const duration = useTravelDuration();
  const { origin, editTargets } = m;
  if (m.failure)
    return (
      <Panel>
        <ErrorState error={m.failure.error} onRetry={() => m.failure?.refetch()} />
      </Panel>
    );
  if (m.pending)
    return (
      <Panel>
        <LoadingState layout="detail" />
      </Panel>
    );
  if (!origin || !m.total)
    return (
      <Panel>
        <EmptyState title={t("verified.needRooms")} />
      </Panel>
    );
  const missing = m.total - m.saved;

  return (
    <Panel stack>
      <PanelHeader variant="page" title={t("verified.title")} description={t("matrix.timesHint")} />
      <RouteDirectory rooms={m.directory} origin={origin} onChange={m.setOrigin} disabled={m.batch}>
        {m.times.error ? (
          <ErrorState error={m.times.error} onRetry={() => m.times.refetch()} />
        ) : m.times.isPending ? (
          <LoadingState />
        ) : (
          <>
            <div className="ui-stack" data-compact="true">
              <div className="route-search ui-filter-surface">
                <Input
                  type="search"
                  label={t("routes.workspace", { room: origin.code })}
                  placeholder={t("verified.search")}
                  value={m.search}
                  onChange={(e) => m.filter(e.target.value)}
                />
                {!m.batch && missing > 1 && (
                  <Button variant="secondary" onClick={m.start}>
                    <ListChecks aria-hidden="true" />
                    {t("routes.batch")}
                  </Button>
                )}
              </div>
              <div className="route-summary route-progress">
                <strong>
                  {t("matrix.progress", { room: origin.code, saved: m.saved, total: m.total })}
                </strong>
                <ProgressMeter max={m.total} value={m.saved} label={t("verified.title")} />
              </div>
            </div>
            {m.batch ? (
              <PanelHeader
                level="h3"
                title={t("routes.batch")}
                description={t("routes.batchHint")}
                actions={
                  <>
                    <CancelButton onClick={m.reset}>{t("routes.cancel")}</CancelButton>
                    <Button disabled={!m.selected.length} onClick={m.apply}>
                      {t("routes.use", { count: m.selected.length })}
                    </Button>
                  </>
                }
              />
            ) : (
              <ChoiceGroup
                layout="wrap"
                label={t("verified.destinations")}
                variant="filter"
                stretch={false}
                value={m.mode}
                onChange={m.setMode}
                options={[
                  { value: "all", label: t("routes.all") },
                  { value: "missing", label: t("routes.missing", { count: missing }) },
                  { value: "known", label: t("routes.known", { count: m.saved }) },
                ]}
              />
            )}
            {!m.groups.length && (
              <EmptyState
                title={t(
                  m.mode === "missing" && !missing && !m.batch
                    ? "routes.complete"
                    : "verified.noMatch",
                )}
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      m.filter("");
                      m.setMode("all");
                      m.reset();
                    }}
                  >
                    {t("routes.all")}
                  </Button>
                }
              />
            )}
            {m.batch ? (
              m.groups.map((rooms) => {
                const ids = rooms.map((room) => room.id);
                const all = ids.every((id) => m.selection.includes(id));
                return (
                  <section className="ui-stack" data-compact="true" key={rooms[0]?.floor}>
                    <div className="ui-inline-summary">
                      <h3 className="ui-eyebrow">{rooms[0]?.area}</h3>
                      <GroupCheckbox
                        some={ids.some((id) => m.selection.includes(id))}
                        label={t("routes.selectFloor", { count: ids.length })}
                        checked={all}
                        onChange={(e) => m.toggle(ids, e.target.checked)}
                      />
                    </div>
                    <div className="route-stops">
                      {rooms.map((room) => (
                        <Checkbox
                          key={room.id}
                          checked={m.selection.includes(room.id)}
                          label={room.label}
                          onChange={(e) => m.toggle([room.id], e.target.checked)}
                        />
                      ))}
                    </div>
                  </section>
                );
              })
            ) : (
              <div className="route-stops">
                {m.visible.map((room) => {
                  const entry = m.index.get(room.id);
                  const measured = entry?.known && entry.seconds != null;
                  return (
                    <SelectionButton
                      key={room.id}
                      variant="row"
                      selected={false}
                      onClick={() => m.edit(room.id)}
                    >
                      <span className="route-line">
                        <span className="route-identity">
                          <span>{room.label}</span>
                          <small>{room.area}</small>
                        </span>
                        <span className="route-duration">
                          {measured ? (
                            <>
                              <strong>{duration(entry.seconds ?? 0)}</strong>
                              <Pencil size={15} aria-hidden="true" />
                            </>
                          ) : (
                            <>
                              <ValueText tone="warning">{t("verified.add")}</ValueText>
                              <Plus size={16} aria-hidden="true" />
                            </>
                          )}
                        </span>
                      </span>
                    </SelectionButton>
                  );
                })}
              </div>
            )}
          </>
        )}
      </RouteDirectory>
      {editTargets.length > 0 && (
        <TransferTimeEditor
          key={origin.id + editTargets[0]?.id}
          from={origin}
          targets={editTargets}
          batch={m.batch}
          onClose={m.close}
          onSaved={m.finish}
          swap={m.swap}
        />
      )}
    </Panel>
  );
}
