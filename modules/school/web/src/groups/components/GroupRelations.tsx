import type { usePlanningGroups } from "../hooks/usePlanningGroups";

import {
  DetailSection,
  Panel,
  PanelHeader,
  RecordRow,
  rowLabel,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";

import { GroupCandidatesButton } from "../inspection/components/CandidateRoster";
import { DivisionCompleteness } from "../inspection/components/DivisionCompleteness";
import { groupMembers, sharedStudents } from "../membership";
import { EditMembership } from "./EditMembership";

type Model = Pick<
  ReturnType<typeof usePlanningGroups>,
  "selected" | "memberIds" | "groups" | "context" | "students"
>;
export function GroupRelations({ model }: { model: Model }) {
  const { t } = useTranslation("school");
  const { selected, memberIds, groups, context, students } = model;
  if (!selected) return null;
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={rowLabel(selected)}
        description={t("relations.description")}
        actions={
          <>
            {selected.membership_mode === "explicit" &&
              students.allowed &&
              context.membershipAvailable && (
                <EditMembership
                  key={String(selected.id)}
                  group={String(selected.id)}
                  name={rowLabel(selected)}
                  context={context}
                  students={students}
                />
              )}
            <GroupCandidatesButton group={selected} />
          </>
        }
      />
      <ValueGroup>
        <ValueText>{t("roster.count", { count: memberIds.length })}</ValueText>
      </ValueGroup>
      {!!selected.division_id && (
        <DivisionCompleteness
          key={String(selected.division_id)}
          division={String(selected.division_id)}
        />
      )}
      <DetailSection title={t("relations.concurrent")}>
        <p>{t("relations.hint")}</p>
        <ul className="ui-plain-list">
          {groups
            .filter((row) => row.id !== selected.id)
            .map((row) => {
              const shared = sharedStudents(selected.id, row.id, context);
              const otherCount = new Set(
                groupMembers(row.id, context).map((member) => member.student_id),
              ).size;
              return (
                <RecordRow
                  key={String(row.id)}
                  title={rowLabel(row)}
                  metadata={
                    <>
                      <ValueText>{t("roster.count", { count: otherCount })}</ValueText>
                      <ValueText
                        tone={
                          !context.membershipAvailable
                            ? "warning"
                            : shared.length
                              ? "danger"
                              : "success"
                        }
                      >
                        {t(
                          !context.membershipAvailable
                            ? "relations.unverified"
                            : shared.length
                              ? "relations.shared"
                              : "relations.disjoint",
                          { count: shared.length },
                        )}
                      </ValueText>
                    </>
                  }
                >
                  {context.membershipAvailable && (
                    <div
                      className="visual-overlap"
                      role="img"
                      aria-label={t("relations.overlap", {
                        count: shared.length,
                        selected: memberIds.length,
                        other: otherCount,
                      })}
                    >
                      <div>
                        <span
                          style={{
                            width: `${memberIds.length ? (shared.length / memberIds.length) * 100 : 0}%`,
                          }}
                        />
                      </div>
                      <div>
                        <span
                          style={{
                            width: `${otherCount ? (shared.length / otherCount) * 100 : 0}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}
                </RecordRow>
              );
            })}
        </ul>
        {groups.length < 2 && <p>{t("relations.needGroup")}</p>}
      </DetailSection>
      <DetailSection title={t("relations.members")}>
        <ul className="ui-plain-list">
          {memberIds.map((id) => (
            <RecordRow
              key={id}
              title={students.roster.get(id)?.name ?? t("selection.unavailable")}
            />
          ))}
        </ul>
        {!memberIds.length && <p>{t("relations.empty")}</p>}
      </DetailSection>
    </Panel>
  );
}
