"use client";
import { rowLabel } from "@/core/records/format";
import { DateBadge } from "@/core/time/DateBadge";
import { schoolDay, timeLabel } from "@/core/time/school";
import { ButtonLink } from "@/core/ui/actions/Button";
import { Badge, BadgeGroup } from "@/core/ui/feedback/Badge";
import { ErrorState } from "@/core/ui/feedback/ErrorState";
import { LoadingState } from "@/core/ui/feedback/LoadingState";
import { Panel, PanelHeader } from "@/core/ui/layout/Panel";
import { journalHref } from "@/modules/classbook/journal";

import { useSchoolTasks } from "../hooks/useSchoolTasks";

export function SchoolTasks() {
  const { lessonsEnabled, draftsEnabled, lessons, drafts, openLessons, openVersions } =
    useSchoolTasks();
  return (
    <div className="dashboard-columns">
      {lessonsEnabled && (
        <Panel className="ui-stack">
          <PanelHeader
            title="Rozepsané zápisy"
            description="Zápisy od začátku měsíce do dneška, od nejstaršího."
          />
          {lessons.isPending ? (
            <LoadingState>Načítám zápisy…</LoadingState>
          ) : lessons.isError ? (
            <ErrorState
              title="Zápisy se nepodařilo načíst"
              error={lessons.error}
              onRetry={() => lessons.refetch()}
            />
          ) : (
            <>
              <BadgeGroup>
                <Badge tone={openLessons.length ? "warning" : "neutral"}>
                  K doplnění {openLessons.length}
                </Badge>
              </BadgeGroup>
              {openLessons.length ? (
                <ul className="dashboard-list">
                  {openLessons.slice(0, 5).map((entry) => (
                    <li className="dashboard-row" key={entry.id}>
                      <div className="dashboard-record">
                        <h3>{entry.topic || "Doplnit probranou látku"}</h3>
                        <BadgeGroup>
                          <DateBadge value={entry.starts_at} label="Datum výuky" />
                          <Badge kind="time">{timeLabel(entry.starts_at)}</Badge>
                        </BadgeGroup>
                      </div>
                      <ButtonLink
                        href={journalHref(
                          { key: entry.id, starts: entry.starts_at, entry },
                          schoolDay(entry.starts_at),
                        )}
                      >
                        Otevřít zápis
                      </ButtonLink>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>V tomto měsíci nejsou žádné rozepsané zápisy.</p>
              )}
              <ButtonLink href="/app/classbook?view=lessons">Deník výuky</ButtonLink>
            </>
          )}
        </Panel>
      )}
      {draftsEnabled && (
        <Panel className="ui-stack">
          <PanelHeader
            title="Rozpracované rozvrhy"
            description="Návrhy, které ještě nebyly publikovány."
          />
          {drafts.isPending ? (
            <LoadingState>Načítám návrhy…</LoadingState>
          ) : drafts.isError ? (
            <ErrorState
              title="Návrhy se nepodařilo načíst"
              error={drafts.error}
              onRetry={() => drafts.refetch()}
            />
          ) : (
            <>
              <BadgeGroup>
                <Badge>Návrhy {openVersions.length}</Badge>
              </BadgeGroup>
              {openVersions.length ? (
                <ul className="dashboard-list">
                  {openVersions.slice(0, 5).map((version) => (
                    <li className="dashboard-row" key={String(version.id)}>
                      <div className="dashboard-record">
                        <h3>{rowLabel(version)}</h3>
                        <BadgeGroup>
                          <Badge>Rozpracováno</Badge>
                        </BadgeGroup>
                      </div>
                      <ButtonLink
                        href={`/app/timetable?view=manage&step=versions&plan=${encodeURIComponent(String(version.teaching_plan_id))}&version=${encodeURIComponent(String(version.id))}`}
                      >
                        Otevřít návrh
                      </ButtonLink>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>Nemáte žádný rozpracovaný návrh rozvrhu.</p>
              )}
              <ButtonLink href="/app/timetable?view=manage">Příprava rozvrhu</ButtonLink>
            </>
          )}
        </Panel>
      )}
    </div>
  );
}
