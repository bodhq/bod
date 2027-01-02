import type { PlacementIssue } from "../validation";

import { RecordRow, ValueText } from "@bod/core";

import { usePlacementMessages } from "../hooks/usePlacementMessages";

// pro problemy konkretniho umisteni, celkovou analyzu nech v kontrole.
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
                  <ValueText kind="group">{details.group}</ValueText>
                  <ValueText kind="person">{details.teacher}</ValueText>
                  <ValueText kind="time">{details.time}</ValueText>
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
