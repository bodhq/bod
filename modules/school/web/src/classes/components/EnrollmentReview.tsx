import type { EnrollmentModel } from "../hooks/useBulkEnrollment";

import {
  addDays,
  Checkbox,
  DateText,
  DetailSection,
  dateLabel,
  Pagination,
  RecordRow,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { ArrowRight } from "lucide-react";

import { EnrollmentImpacts } from "../impacts/components/EnrollmentImpacts";
import { LinkedValidation } from "./LinkedValidation";

export function EnrollmentReview({ m }: { m: EnrollmentModel }) {
  const preview = m.snapshot?.data;
  if (!preview || !m.snapshot) return null;
  const offset = Math.min(m.offset, Math.max(0, Math.floor((preview.rows.length - 1) / 30) * 30));
  const rows = [...preview.rows]
    .sort((a, b) => Number(!!b.conflicts.length) - Number(!!a.conflicts.length))
    .slice(offset, offset + 30);
  return (
    <div className="ui-stack">
      <div className="ui-inline-summary">
        <ValueText>
          <DateText value={preview.effective_on} />
          {" – "}
          <DateText value={addDays(preview.planned_until, -1)} />
        </ValueText>
        <ValueText tone={preview.conflict_count ? "warning" : "neutral"}>
          {m.t("enrollment.conflicts")} <strong>{preview.conflict_count}</strong>
        </ValueText>
      </div>
      {preview.validation_issues?.length ? (
        <LinkedValidation issues={preview.validation_issues} />
      ) : (
        !preview.confirmation_available && <p role="alert">{m.t("enrollment.blocked")}</p>
      )}
      <EnrollmentImpacts
        key={preview.preview_revision}
        request={m.snapshot.request}
        preview={preview}
        disabled={m.resolutionChanged || m.pending || m.uncertain}
      >
        <fieldset disabled={m.pending || m.uncertain} className="ui-stack">
          <ul className="ui-plain-list">
            {rows.map((row) => (
              <RecordRow key={row.student_id} title={row.student_name ?? m.t("enrollment.student")}>
                <ValueGroup>
                  <ValueText>
                    <span className="sr-only">{m.t("enrollment.source")} </span>
                    {row.current_class_name ?? m.t("enrollment.noClass")}
                  </ValueText>
                  <ArrowRight aria-hidden="true" size={16} />
                  <ValueText>
                    <span className="sr-only">{m.t("enrollment.destination")} </span>
                    {row.target_class_name ?? m.t("enrollment.target")}
                  </ValueText>
                </ValueGroup>
                {!!row.conflicts.length && (
                  <ul>
                    {row.conflicts.map((code) => (
                      <li key={code}>{m.t(`enrollment.conflict.${code}`)}</li>
                    ))}
                  </ul>
                )}
                {row.current_enrollment_action === "retire" && row.current_enrollment_id && (
                  <Checkbox
                    label={m.t("enrollment.retireEnrollment")}
                    checked={m.retireEnrollments.includes(row.current_enrollment_id)}
                    onChange={(event) =>
                      row.current_enrollment_id &&
                      m.toggleEnrollment(row.current_enrollment_id, event.target.checked)
                    }
                  />
                )}
                {!!row.affected_memberships.length && (
                  <DetailSection title={m.t("enrollment.resolveGroups")}>
                    <p>{m.t("enrollment.resolveGroupsHint")}</p>
                    {row.affected_memberships.map((membership) => (
                      <div className="ui-stack" key={membership.membership_id}>
                        <Checkbox
                          label={m.t(
                            membership.planned_action === "retire"
                              ? "enrollment.retireMembership"
                              : "enrollment.closeMembership",
                            { name: membership.group_name },
                          )}
                          disabled={!(membership.can_close || membership.can_retire)}
                          checked={m.closeMemberships.includes(membership.membership_id)}
                          onChange={(event) =>
                            m.toggleMembership(membership.membership_id, event.target.checked)
                          }
                        />
                        <ValueText>
                          {membership.valid_to
                            ? m.t("student.range", {
                                from: dateLabel(membership.valid_from),
                                to: dateLabel(addDays(membership.valid_to, -1)),
                              })
                            : m.t("student.from", { date: dateLabel(membership.valid_from) })}
                        </ValueText>
                      </div>
                    ))}
                  </DetailSection>
                )}
                {!!row.leaving_groups.length && (
                  <DetailSection title={m.t("enrollment.leavingGroups")}>
                    <ul>
                      {row.leaving_groups.map((group) => (
                        <li key={`${group.membership_type}:${group.group_id}:${group.valid_from}`}>
                          {group.group_name}
                        </li>
                      ))}
                    </ul>
                  </DetailSection>
                )}
                {!!row.joining_groups.length && (
                  <DetailSection title={m.t("enrollment.joiningGroups")}>
                    <ul>
                      {row.joining_groups.map((group) => (
                        <li key={`${group.membership_type}:${group.group_id}:${group.valid_from}`}>
                          {group.group_name}
                        </li>
                      ))}
                    </ul>
                  </DetailSection>
                )}
              </RecordRow>
            ))}
          </ul>
        </fieldset>
        <Pagination
          offset={offset}
          pageSize={30}
          count={rows.length}
          total={preview.rows.length}
          onChange={m.setOffset}
          pending={m.pending}
        />
        {m.resolutionChanged && <p role="status">{m.t("enrollment.recheckRequired")}</p>}
      </EnrollmentImpacts>
      <small>{m.t("enrollment.audiences")}</small>
    </div>
  );
}
