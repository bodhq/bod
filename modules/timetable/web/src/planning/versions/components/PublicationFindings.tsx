import type { PublicationIssue } from "@bod/api-client/types.gen";
import type { ReactNode } from "react";

import { Button, DetailSection, Pagination, useTranslation } from "@bod/core";
import { useId, useState } from "react";

import { publicationGroups, publicationTitle } from "../publication";

export function PublicationFindings({
  issues,
  renderFinding,
}: {
  issues: PublicationIssue[];
  renderFinding: (issue: PublicationIssue) => ReactNode;
}) {
  const { t } = useTranslation("timetable");
  const [expanded, setExpanded] = useState("");
  const [page, setPage] = useState(0);
  const id = useId();
  return (
    <div className="ui-stack">
      {publicationGroups(issues).map(({ reason, findings }, index) => {
        const first = findings[0];
        if (!first) return null;
        const grouped = findings.length > 1,
          open = !grouped || expanded === reason;
        const offset = Math.min(page, Math.max(0, Math.floor((findings.length - 1) / 10) * 10));
        const contentId = `${id}-${index}`;
        if (!grouped)
          return (
            <ul key={reason} className="ui-plain-list">
              {renderFinding(first)}
            </ul>
          );
        return (
          <DetailSection key={reason} title={t(publicationTitle(first.reason))}>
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
                  <ul className="ui-plain-list">
                    {findings.slice(offset, offset + 10).map(renderFinding)}
                  </ul>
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
