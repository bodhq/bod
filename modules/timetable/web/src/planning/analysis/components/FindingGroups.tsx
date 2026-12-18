import type { ReactNode } from "react";

import { Button, Pagination, PanelHeader, useTranslation } from "@bod/core";
import { useId, useState } from "react";

type FindingGroup<T> = {
  key: string;
  title: string;
  findings: T[];
  status?: ReactNode;
  action?: ReactNode;
};
const pageSize = 10;

export function FindingGroups<T>({
  groups,
  renderPage,
}: {
  groups: FindingGroup<T>[];
  renderPage: (rows: T[], group?: FindingGroup<T>) => ReactNode;
}) {
  const { t } = useTranslation("timetable");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const id = useId();
  if (!groups.length) return null;
  return (
    <ul className="ui-stack">
      {groups.map((group, index) => {
        const { key, title, findings, status, action } = group;
        if (!findings.length) return null;
        if (findings.length === 1) return <li key={key}>{renderPage(findings)}</li>;
        const open = expanded === null ? groups.length === 1 : expanded === key;
        const start = Math.min(offset, Math.floor((findings.length - 1) / pageSize) * pageSize);
        const contentId = `${id}-${index}`;
        return (
          <li key={key} className="ui-stack gap-2">
            <PanelHeader
              level="h3"
              title={title}
              description={t("analysis.findingTotal", { count: findings.length })}
              actions={
                <>
                  {status}
                  {action}
                  <Button
                    variant="secondary"
                    aria-expanded={open}
                    aria-controls={contentId}
                    onClick={() => {
                      setExpanded(open ? "" : key);
                      setOffset(0);
                    }}
                  >
                    {t(open ? "analysis.hideFindings" : "analysis.showFindings")}
                  </Button>
                </>
              }
            />
            <div id={contentId} className={open ? "ui-stack" : undefined} hidden={!open}>
              {open && (
                <>
                  {renderPage(findings.slice(start, start + pageSize), group)}
                  <Pagination
                    offset={start}
                    count={Math.min(pageSize, findings.length - start)}
                    total={findings.length}
                    pageSize={pageSize}
                    onChange={setOffset}
                  />
                </>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
