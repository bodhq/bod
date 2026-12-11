import type { PlacementIssue } from "../validation";

import { Badge, RecordRow } from "@bod/core";

import { usePlacementMessages } from "../hooks/usePlacementMessages";

export function PlacementIssues({ issues }: { issues: PlacementIssue[] }) {
  const { issueSummary, issueDetails } = usePlacementMessages();
  if (!issues.length) return null;
  return (
    <ul className="ui-stack">
      {issues.map((issue) => {
        const details = issueDetails(issue);
        return (
          <RecordRow
            key={`${issue.code}:${String(issue.entry?.id ?? "")}`}
            title={issueSummary(issue)}
            metadata={
              details && (
                <>
                  <Badge kind="group">{details.group}</Badge>
                  <Badge kind="person">{details.teacher}</Badge>
                  <Badge kind="time">{details.time}</Badge>
                </>
              )
            }
          >
            {details && <p>{details.subject}</p>}
          </RecordRow>
        );
      })}
    </ul>
  );
}
