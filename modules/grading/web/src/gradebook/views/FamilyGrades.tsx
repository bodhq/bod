import type { GradeRead } from "@bod/api-client";

import {
  BackButton,
  ChoiceGroup,
  ClearFiltersButton,
  DateRangePicker,
  DateText,
  DetailPopover,
  dateLabel,
  EmptyState,
  ErrorState,
  LoadingState,
  MasterDetail,
  NavigationButton,
  PaneItem,
  Panel,
  PanelHeader,
  personIdFor,
  SelectionList,
  Skeleton,
  Tooltip,
  useAuthUser,
  useQueryValue,
  useReferenceNames,
  useTranslation,
} from "@bod/core";
import { ChildPicker, resolveChild, useChildren } from "@bod/school";
import { ChevronRight } from "lucide-react";

import { useGradeAverage } from "../../assessments/components/GradeAverage";
import {
  GradeWeightValue,
  isStandardScale,
  useGradeLabel,
} from "../../assessments/components/GradeWeight";
import { lastPeriodDay } from "../../assessments/period";
import { GradePreview } from "../../gradebook/components/GradePreview";
import { AverageBreakdown } from "../components/AverageBreakdown";

type Report = { id: string; name: string; period: string; latest: GradeRead; marks: GradeRead[] };

function GradeSeries({ marks }: { marks: GradeRead[] }) {
  const { t } = useTranslation("grading");
  if (
    marks.length < 2 ||
    !marks.every(
      (mark) =>
        isStandardScale(mark.scale) && mark.scale_values?.[mark.value] === Number(mark.value),
    )
  )
    return null;
  const points = marks
    .slice()
    .reverse()
    .map((g, i) => ({
      x: (100 * i) / (marks.length - 1),
      y: 25 * (Number(g.value) - 1),
      id: g.id,
    }));
  return (
    <div className="grading-series" aria-hidden="true">
      <small>{t("gradeSequence")}</small>
      <div className="grading-plot">
        {[1, 2, 3, 4, 5].map((mark) => (
          <span key={mark} style={{ top: `${(mark - 1) * 25}%` }}>
            {mark}
          </span>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polyline
            vectorEffect="non-scaling-stroke"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            points={points.map((p) => [p.x, p.y].join(",")).join(" ")}
          />
        </svg>
        {points.map((point) => (
          <i key={point.id} style={{ left: `${point.x}%`, top: `${point.y}%` }} />
        ))}
      </div>
      <div className="grading-axis">
        <DateText value={marks.at(-1)?.graded_on ?? ""} />
        <DateText value={marks[0]?.graded_on ?? ""} />
      </div>
    </div>
  );
}

function SubjectResults({
  report,
  back,
  records,
}: {
  report: Report;
  back: () => void;
  records: GradeRead[];
}) {
  const { t, i18n } = useTranslation("grading");
  const [, select] = useQueryValue("grade");
  const label = useGradeLabel();
  const first = report.latest;
  const average = useGradeAverage(first);
  const published = first.status === "published";
  const counted = new Set(average.data?.contributions.map((g) => g.grade_id));
  const excluded = (g: GradeRead) => published && average.isSuccess && !counted.has(g.id);
  return (
    <Panel>
      <div className="ui-master-detail-compact">
        <BackButton label={t("allSubjects")} data-pane-focus onClick={back} />
      </div>
      <PanelHeader title={report.name} description={report.period} />
      {published && (
        <Panel surface="card" className="grading-overview">
          <div className="grading-summary">
            <span>{t("weightedAverage")}</span>
            {average.isPending ? (
              <LoadingState layout="inline" />
            ) : average.isError ? (
              <ErrorState error={average.error} onRetry={average.refetch} />
            ) : average.data.average == null ? (
              <small>{t("noCountedGrades")}</small>
            ) : (
              <>
                <strong>
                  {new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(
                    Number(average.data.average),
                  )}
                </strong>
                <small>{t("periodTotal", { count: average.data.contributions.length })}</small>
              </>
            )}
            {average.isSuccess && (
              <DetailPopover
                title={t("weightedAverage")}
                trigger={(props) => (
                  <NavigationButton {...props} size="default">
                    {t("averageDetail")}
                    <ChevronRight size={16} aria-hidden="true" />
                  </NavigationButton>
                )}
              >
                <AverageBreakdown grade={first} records={records} />
              </DetailPopover>
            )}
          </div>
          <div className="grading-summary">
            <span>{t("lastGrade")}</span>
            <strong>{first.value}</strong>
            <small>
              <DateText value={first.graded_on} />
            </small>
          </div>
          {average.isSuccess && (
            <GradeSeries marks={report.marks.filter((g) => counted.has(g.id))} />
          )}
        </Panel>
      )}
      <PanelHeader title={t("gradeHistory")} />
      <div className="grading-results">
        {report.marks.map((g) => (
          <GradePreview
            variant="row"
            grade={g}
            key={g.id}
            contentClassName="grading-result"
            onOpen={() => select(g.id, { subject: g.subject_id, term: report.id })}
          >
            <span className="grading-result-value">{g.value}</span>
            <span className="grading-copy">
              <strong>{g.assessment_title ?? <DateText value={g.graded_on} />}</strong>
              <small>
                {g.assessment_title && <DateText value={g.graded_on} />}
                {g.teacher_name && <span>{g.teacher_name}</span>}
                {String(g.scale_values?.[g.value]) !== g.value && (
                  <span>{label(g.value, g.scale_values?.[g.value])}</span>
                )}
                {excluded(g) && g.scale_values?.[g.value] != null && (
                  <span>
                    {t(
                      average.data?.exclusions?.[g.id] === "replaced"
                        ? "replacedMark"
                        : "outsideAverage",
                    )}
                  </span>
                )}
                {!published && t("withdrawn")}
              </small>
              {g.comment && <span>{g.comment}</span>}
            </span>
            <GradeWeightValue
              weight={g.weight}
              unmapped={excluded(g) || !published || g.scale_values?.[g.value] == null}
            />
            <ChevronRight size={16} aria-hidden="true" />
          </GradePreview>
        ))}
      </div>
    </Panel>
  );
}

export function FamilyGrades({
  grades,
  pending = false,
}: {
  grades: GradeRead[];
  pending?: boolean;
}) {
  const { t } = useTranslation("grading");
  const user = useAuthUser();
  const { parent, children, available } = useChildren();
  const [student, setStudent] = useQueryValue("student");
  const [subject, setSubject] = useQueryValue("subject");
  const [term] = useQueryValue("term");
  const [view, setView] = useQueryValue("view");
  const [from, setFrom] = useQueryValue("from");
  const [to] = useQueryValue("to");
  const names = useReferenceNames(["subjects"]);
  const activeStudent = parent ? resolveChild(available, student)?.student_id : personIdFor(user);
  const status = view === "withdrawn" ? "withdrawn" : "published";
  const reports = new Map<string, Report>();
  for (const g of grades) {
    if (
      g.student_id !== activeStudent ||
      g.status !== status ||
      (from && g.graded_on < from) ||
      (to && g.graded_on > to)
    )
      continue;
    const id = [g.subject_id, g.period_from, g.period_to].join(":");
    const report = reports.get(id) ?? {
      id,
      name: g.subject_name ?? names.subjects?.[g.subject_id] ?? t("unknownSubject"),
      period: [dateLabel(g.period_from), dateLabel(lastPeriodDay(g))].join(" – "),
      latest: g,
      marks: [] as GradeRead[],
    };
    report.marks.push(g);
    reports.set(id, report);
  }
  const rows = [...reports.values()];
  const active = rows.find(
    (row) => row.latest.subject_id === subject && (!term || term === row.id),
  );
  const report = active ?? rows[0];
  const reset = { subject: "", term: "" };
  const navigation = (
    <Panel>
      <PanelHeader
        variant="page"
        title={parent ? t("pageTitle") : t("myGrades")}
        description={t("myGradesHint")}
      />
      <div className="ui-pane-filters">
        {parent && (
          <ChildPicker
            value={activeStudent ?? student}
            onChange={(id) => setStudent(id, reset)}
            query={children}
          />
        )}
        <DateRangePicker
          label={t("dateFilter")}
          value={{ from, to }}
          onChange={(range) => setFrom(range.from, { to: range.to, ...reset })}
        />
        <ChoiceGroup
          label={t("status")}
          value={status}
          variant="filter"
          layout="grid"
          onChange={(next) => setView(next, reset)}
          options={[
            { value: "published", label: t("currentGrades") },
            { value: "withdrawn", label: t("withdrawnGrades") },
          ]}
        />
      </div>
      {(from || to) && (
        <ClearFiltersButton onClick={() => setFrom("", { to: "", ...reset })}>
          {t("clearPeriod")}
        </ClearFiltersButton>
      )}
      <SelectionList aria-label={t("allSubjects")}>
        {rows.map((row) => (
          <PaneItem
            key={row.id}
            title={row.name}
            selected={report === row}
            onSelect={() => setSubject(row.latest.subject_id, { term: row.id })}
            trailing={
              <Tooltip label={t("lastGrade")}>
                <strong className="grading-result-value">
                  <span className="sr-only">{t("lastGrade")} </span>
                  {row.latest.value}
                </strong>
              </Tooltip>
            }
          >
            <span>{row.period}</span>
          </PaneItem>
        ))}
      </SelectionList>
      {pending && <LoadingState layout="list" />}
      {!pending && !report && activeStudent && (
        <EmptyState
          title={t("empty")}
          description={
            status === "published" && !from && !to ? t("noPublishedGrades") : t("noGradesForFilter")
          }
        />
      )}
    </Panel>
  );
  if (pending || !report)
    return (
      <MasterDetail active={pending && !!subject} navigation={navigation}>
        {pending ? (
          <div aria-hidden="true">
            <Skeleton grouped variant="block" />
          </div>
        ) : null}
      </MasterDetail>
    );
  return (
    <MasterDetail active={!!active} detailKey={report.id} navigation={navigation}>
      <SubjectResults records={grades} report={report} back={() => setSubject("", { term: "" })} />
    </MasterDetail>
  );
}
