import type { usePlanningGroups } from "../hooks/usePlanningGroups";

import {
  Checkbox,
  ChoiceGroup,
  DataTable,
  DetailSection,
  EmptyState,
  Input,
  LoadingState,
  NavigationButton,
  Panel,
  PanelHeader,
  PanelToolbar,
  rowLabel,
  Select,
  textMatcher,
  useTranslation,
  ValueText,
} from "@bod/core";
import { ArrowRight } from "lucide-react";
import { useState } from "react";

import { CandidateRoster } from "../inspection/components/CandidateRoster";
import { DivisionCompleteness } from "../inspection/components/DivisionCompleteness";
import { sharedStudents } from "../membership";
import { EditMembership } from "./EditMembership";
import { StudentIdentifier } from "./StudentIdentifier";

type Model = Pick<
  ReturnType<typeof usePlanningGroups>,
  "selected" | "memberIds" | "directory" | "context" | "students" | "scope"
>;

export function GroupRelations({
  model,
  onOpenLoads,
}: {
  model: Model;
  onOpenLoads?: (id: string) => void;
}) {
  const { t } = useTranslation("school");
  const { selected, memberIds, directory, context, students, scope } = model;
  const [view, setView] = useState("members");
  const [term, setTerm] = useState("");
  if (!selected) return null;
  const id = String(selected.id);
  const editable =
    selected.membership_mode === "explicit" && students.allowed && context.membershipAvailable;
  const entry = directory.find((item) => item.id === id);
  return (
    <Panel stack="compact">
      <PanelHeader
        variant="title"
        title={entry?.name ?? rowLabel(selected)}
        description={
          context.membershipAvailable
            ? [
                entry?.source,
                t("groups.studentsCount", { count: memberIds.length }),
                scope?.interval.label,
              ]
                .filter(Boolean)
                .join(", ")
            : t("relations.unverified")
        }
      />
      <PanelToolbar>
        {(editable || onOpenLoads) && (
          <>
            {editable && (
              <EditMembership
                group={id}
                name={rowLabel(selected)}
                context={context}
                students={students}
              />
            )}
            {onOpenLoads && (
              <NavigationButton size="default" onClick={() => onOpenLoads(id)}>
                {t("groups.loads")}
                <ArrowRight size={16} aria-hidden="true" />
              </NavigationButton>
            )}
          </>
        )}
      </PanelToolbar>
      <div className="ui-view-filters">
        <PanelToolbar>
          <ChoiceGroup
            variant="filter"
            layout="grid"
            stretch
            label={t("groups.detail")}
            value={view}
            onChange={setView}
            options={[
              { value: "members", label: t("groups.students") },
              { value: "compare", label: t("groups.compare") },
              { value: "review", label: t("groups.review") },
            ]}
          />
          {view === "members" &&
            context.membershipAvailable &&
            students.allowed &&
            !students.error &&
            memberIds.length > 0 && <StudentSearch term={term} onChange={setTerm} />}
        </PanelToolbar>
      </div>
      {!!selected.division_id && (
        <DivisionCompleteness division={String(selected.division_id)} summary={view !== "review"} />
      )}
      {view === "review" ? (
        <CandidateRoster group={selected} />
      ) : view === "members" ? (
        context.membershipAvailable && (
          <GroupStudents students={students} ids={memberIds} term={term} />
        )
      ) : context.membershipAvailable ? (
        <GroupComparison model={model} id={id} />
      ) : (
        <EmptyState title={t("relations.unverified")} />
      )}
    </Panel>
  );
}

function GroupComparison({ model, id }: { model: Model; id: string }) {
  const { t } = useTranslation("school");
  const [onlyShared, setOnlyShared] = useState(false);
  const [other, setOther] = useState("");
  const options = model.directory
    .filter((row) => row.id !== id)
    .map((row) => ({ ...row, shared: sharedStudents(id, row.id, model.context) }));
  const visible = options.filter((row) => !onlyShared || row.shared.length);
  const target = visible.find((row) => row.id === other);
  if (!options.length) return <EmptyState title={t("relations.needGroup")} />;
  return (
    <DetailSection title={t("relations.concurrent")}>
      <p>{t("groups.compareHint")}</p>
      <Checkbox
        label={t("groups.sharedOnly")}
        checked={onlyShared}
        onChange={(event) => setOnlyShared(event.target.checked)}
      />
      {!visible.length ? (
        <EmptyState title={t("groups.noneShared")} />
      ) : (
        <Select
          searchable
          label={t("groups.compareWith")}
          value={target?.id ?? ""}
          onValueChange={setOther}
        >
          <option value="">{t("groups.selectOther")}</option>
          {visible.map((row) => (
            <option data-category={row.category} key={row.id} value={row.id}>
              {row.label}
            </option>
          ))}
        </Select>
      )}
      {target && (
        <ValueText role="status" tone={target.shared.length ? "danger" : "success"}>
          {target.shared.length
            ? t("relations.shared", { count: target.shared.length })
            : t("relations.disjoint")}
        </ValueText>
      )}
      {target && target.shared.length > 0 && (
        <SharedRoster key={target.id} ids={target.shared} students={model.students} />
      )}
    </DetailSection>
  );
}

function StudentSearch({ term, onChange }: { term: string; onChange: (value: string) => void }) {
  const { t } = useTranslation("school");
  return (
    <Input
      type="search"
      fieldWidth="standard"
      aria-label={t("selection.search")}
      placeholder={t("selection.search")}
      title={t("selection.studentSearch")}
      value={term}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

type RosterProps = { students: Model["students"]; ids: string[] };

function SharedRoster({ students, ids }: RosterProps) {
  const [term, setTerm] = useState("");
  return (
    <>
      {students.allowed && !students.error && (
        <PanelToolbar>
          <StudentSearch term={term} onChange={setTerm} />
        </PanelToolbar>
      )}
      <GroupStudents students={students} ids={ids} term={term} />
    </>
  );
}

function GroupStudents({ students, ids, term }: RosterProps & { term: string }) {
  const { t, i18n } = useTranslation("school");
  if (!ids.length) return <EmptyState title={t("relations.empty")} />;
  if (!students.allowed) return <p>{t("groups.unavailableNames")}</p>;
  if (students.error) return null;
  if (!students.ready && !students.roster.size)
    return <LoadingState layout="list">{t("copy.loadingGroupMembership")}</LoadingState>;
  const matches = textMatcher(term, "words");
  const rows = ids
    .map((id) => {
      const student = students.roster.get(id);
      return {
        id,
        name: student?.name ?? t("selection.unavailable"),
        identifier: student?.identifier,
      };
    })
    .filter((row) => matches([row.name, row.identifier].join(" ")))
    .sort((a, b) => a.name.localeCompare(b.name, i18n.resolvedLanguage));
  return (
    <>
      {rows.length ? (
        <DataTable
          label={t("groups.students")}
          rows={rows}
          getKey={(row) => row.id}
          columns={[
            { key: "name", label: t("selection.student"), render: (row) => row.name },
            ...(ids.some((id) => students.roster.get(id)?.identifier)
              ? [
                  {
                    key: "identifier",
                    label: t("selection.identifier"),
                    render: (row: (typeof rows)[number]) => (
                      <StudentIdentifier value={row.identifier} />
                    ),
                  },
                ]
              : []),
          ]}
        />
      ) : (
        <EmptyState title={t("groups.noMembersMatch")} />
      )}
    </>
  );
}
