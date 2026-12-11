import type { PublicationIssue, TimetableIssue } from "@bod/api-client/types.gen";
import type { ReactNode } from "react";

import { Button, DetailSection, Pagination, useTranslation } from "@bod/core";
import { useId, useState } from "react";

import { publicationGroups, publicationTitle, type ReviewFinding } from "../publication";

export function PublicationFindings({
  issues,
  diagnostics = [],
  renderFindings,
}: {
  issues: PublicationIssue[];
  diagnostics?: TimetableIssue[];
  renderFindings: (findings: ReviewFinding[]) => ReactNode;
}) {
  const { t } = useTranslation("timetable");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const id = useId();
  const groups = publicationGroups(issues, diagnostics);
  const firstGroup = groups.find((group) => group.findings.length > 1)?.reason;
  return (
    <div className="ui-stack">
      {groups.map(({ reason, findings }, index) => {
        const first = findings[0];
        if (!first) return null;
        const grouped = findings.length > 1,
          open = !grouped || (expanded === null ? reason === firstGroup : expanded === reason);
        const offset = Math.min(page, Math.max(0, Math.floor((findings.length - 1) / 10) * 10));
        const contentId = `${id}-${index}`;
        if (!grouped) return <div key={reason}>{renderFindings([first])}</div>;
        return (
          <DetailSection key={reason} title={t(publicationTitle(reason))}>
            {grouped && (
              <div className="page-actions">
                <p>{t("publication.findingCount", { count: findings.length })}</p>
                <Button
                  variant="secondary"
                  aria-expanded={open}
                  aria-controls={contentId}
                  onClick={() => {
                    setExpanded(open ? "" : reason);
                    setPage(0);
                  }}
                >
                  {t(open ? "analysis.hideFindings" : "analysis.showFindings")}
                </Button>
              </div>
            )}
            <div id={contentId} hidden={!open}>
              {open && (
                <>
                  {renderFindings(findings.slice(offset, offset + 10))}
                  <Pagination
                    offset={offset}
                    count={findings.slice(offset, offset + 10).length}
                    total={findings.length}
                    pageSize={10}
                    onChange={setPage}
                  />
                </>
              )}
            </div>
          </DetailSection>
        );
      })}
    </div>
  );
}
