import type { GradeRead } from "@bod/api-client";

import {
  addDays,
  Button,
  ChoiceGroup,
  DateRangePicker,
  DateText,
  dateLabel,
  EmptyState,
  ErrorState,
  LoadingState,
  MasterDetail,
  Panel,
  PanelHeader,
  personIdFor,
  SelectionButton,
  Tooltip,
  useAuthUser,
  useQueryValue,
  useReferenceNames,
  useTranslation,
} from "@bod/core";
import { ChildPicker, resolveChild, useChildren } from "@bod/school";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { useGradeAverage } from "../../assessments/components/GradeAverage";
import {
  GradeWeightValue,
  isStandardScale,
  useGradeLabel,
} from "../../assessments/components/GradeWeight";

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

function SubjectResults({ report, back }: { report: Report; back: () => void }) {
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
      <div className="grading-return">
        <Button variant="secondary" onClick={back}>
          <ChevronLeft aria-hidden="true" />
          {t("allSubjects")}
        </Button>
      </div>
      <PanelHeader title={report.name} description={report.period} />
      {published && (
        <div className="grading-overview">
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
          </div>
          {average.isSuccess && (
            <GradeSeries marks={report.marks.filter((g) => counted.has(g.id))} />
          )}
        </div>
      )}
      <div className="grading-results">
        {report.marks.map((g) => (
          <SelectionButton
            variant="row"
            selected={false}
            key={g.id}
            contentClassName="grading-result"
            onClick={() => select(g.id)}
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
                  <span>{t("outsideAverage")}</span>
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
          </SelectionButton>
        ))}
      </div>
    </Panel>
  );
}

export function FamilyGrades({ grades }: { grades: GradeRead[] }) {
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
      period: [dateLabel(g.period_from), dateLabel(addDays(g.period_to, -1))].join(" – "),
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
      <PanelHeader title={parent ? t("pageTitle") : t("myGrades")} />
      {parent && (
        <ChildPicker
          value={activeStudent ?? student}
          onChange={(id) => setStudent(id, reset)}
          query={children}
        />
      )}
      <ChoiceGroup
        label={t("status")}
        value={status}
        variant="filter"
        layout="wrap"
        onChange={(next) => setView(next, reset)}
        options={[
          { value: "published", label: t("currentGrades") },
          { value: "withdrawn", label: t("withdrawnGrades") },
        ]}
      />
      <DateRangePicker
        label={t("dateFilter")}
        value={{ from, to }}
        onChange={(range) => setFrom(range.from, { to: range.to, ...reset })}
      />
      {(from || to) && (
        <Button size="sm" variant="secondary" onClick={() => setFrom("", { to: "", ...reset })}>
          {t("clearPeriod")}
        </Button>
      )}
      <div className="grading-subjects">
        {rows.map((row) => (
          <SelectionButton
            variant="row"
            key={row.id}
            contentClassName="grading-subject"
            selected={report === row}
            onClick={() => setSubject(row.latest.subject_id, { term: row.id })}
          >
            <span className="grading-copy">
              <strong>{row.name}</strong>
              <small>{row.period}</small>
            </span>
            <Tooltip label={t("lastGrade")}>
              <strong>
                <span className="sr-only">{t("lastGrade")} </span>
                {row.latest.value}
              </strong>
            </Tooltip>
            <ChevronRight size={16} aria-hidden="true" />
          </SelectionButton>
        ))}
      </div>
      {!report && activeStudent && (
        <EmptyState
          title={t("empty")}
          description={
            status === "published" && !from && !to ? t("noPublishedGrades") : t("noGradesForFilter")
          }
        />
      )}
    </Panel>
  );
  if (!report) return navigation;
  return (
    <MasterDetail active={!!active} navigation={navigation}>
      <SubjectResults report={report} back={() => setSubject("", { term: "" })} />
    </MasterDetail>
  );
}
