import type { ActivityResult, ConvertedGrade, GradeProposalRead } from "@bod/api-client";

import { zGradeProposalInput } from "@bod/api-client/zod.gen";
import {
  addDays,
  CommandForm,
  DatePicker,
  DateRangePicker,
  DetailList,
  Dialog,
  ErrorState,
  Input,
  isSchoolDate,
  LoadingState,
  NavigationButton,
  Panel,
  Select,
  Textarea,
  useTranslation,
} from "@bod/core";
import { weightDigits, weightValue } from "@bod/core/grade-weight";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { AssignmentGradeButton } from "../../../workspace/views/AssignmentGradeButton";
import { activityQueries, useActivityActions } from "../../api";

const fields = zGradeProposalInput.shape;
const scaleBounds = fields.scale.toJSONSchema();

export function ActivityGradeFlow({
  result,
  version,
  offset,
  name,
  onClose,
}: {
  result: ActivityResult;
  version: string;
  offset: number;
  name: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("assignments");
  const actions = useActivityActions();
  const [proposalId, setProposalId] = useState(result.grade_proposal_id ?? "");
  const detail = useQuery(activityQueries.proposal(proposalId));
  const proposal = detail.data;
  const [converted, setConverted] = useState<ConvertedGrade | null>(null);
  const [v, set] = useState({ scale: "1\n2\n3\n4\n5", value: "", weight: "1" });
  const teaching = result.teaching_context;
  const [period, setPeriod] = useState({
    from: teaching.period_from,
    to: addDays(teaching.period_to, -1),
  });
  const [day, setDay] = useState(teaching.graded_on);
  const gradeId = converted?.grade_id ?? proposal?.grade_id;
  const eligibility = useQuery({
    ...activityQueries.results(version, offset, day),
    enabled: !!proposal && !gradeId && isSchoolDate(day),
  });
  const current = eligibility.data?.find((row) => row.attempt_id === result.attempt_id);
  const scale = v.scale
    .split("\n")
    .map((row) => row.trim())
    .filter(Boolean);
  const weight = weightValue(v.weight);
  const validScale =
    fields.scale.safeParse(scale).success &&
    new Set(scale).size === scale.length &&
    scale.every((value) => fields.value.safeParse(value).success);
  const closeRef = useRef<(() => void) | null>(null);
  const title = gradeId
    ? t("author.gradeCreated")
    : proposalId
      ? t("author.convertGrade")
      : t("author.proposeGrade");
  const content = () => {
    if (proposalId && !gradeId && (detail.isPending || detail.error))
      return (
        <Panel stack>
          {detail.error ? (
            <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
          ) : (
            <LoadingState />
          )}
          <div className="page-actions">
            <NavigationButton size="default" onClick={onClose}>
              {t("back")}
            </NavigationButton>
          </div>
        </Panel>
      );
    if (gradeId)
      return (
        <Panel stack>
          <p>
            {name}
            {": "}
            {proposal?.value}
          </p>
          <p>{t("author.gradeDraftHint")}</p>
          <div className="page-actions">
            <AssignmentGradeButton id={gradeId}>{t("author.openGrade")}</AssignmentGradeButton>
            <NavigationButton size="default" onClick={onClose}>
              {t("back")}
            </NavigationButton>
          </div>
        </Panel>
      );
    if (proposal)
      return (
        <CommandForm
          presentation="inline"
          closeRef={closeRef}
          recoverable
          key={proposal.id}
          title={t("author.convertGrade")}
          submitLabel={t("author.convertGrade")}
          values={{ period, day }}
          onClose={onClose}
          onSaved={(value) => setConverted(value as ConvertedGrade)}
          disabled={
            !!eligibility.error ||
            eligibility.isFetching ||
            !current?.can_convert_to_grade ||
            current.grade_proposal_id !== proposal.id ||
            !isSchoolDate(period.from) ||
            !isSchoolDate(period.to) ||
            !isSchoolDate(day) ||
            period.from > period.to ||
            day < period.from ||
            day > period.to
          }
          onSubmit={() =>
            actions.convertGrade(proposal.id, {
              period_from: period.from,
              period_to: addDays(period.to, 1),
              graded_on: day,
            })
          }
        >
          <DetailList
            items={[
              { key: "student", label: t("author.student"), value: name },
              { key: "grade", label: t("author.gradeValue"), value: proposal.value },
              { key: "weight", label: t("author.weight"), value: String(proposal.weight) },
            ]}
          />
          <p>{t("author.gradeDraftHint")}</p>
          {eligibility.error ? (
            <ErrorState error={eligibility.error} onRetry={() => eligibility.refetch()} />
          ) : (
            isSchoolDate(day) &&
            !eligibility.isPending &&
            !current?.can_convert_to_grade && <p role="status">{t("author.conversionBlocked")}</p>
          )}
          <DateRangePicker label={t("author.period")} value={period} onChange={setPeriod} />
          <DatePicker label={t("author.gradedOn")} value={day} onChange={setDay} required />
        </CommandForm>
      );
    return (
      <CommandForm
        presentation="inline"
        closeRef={closeRef}
        recoverable
        key="proposal"
        title={t("author.proposeGrade")}
        feedback="draft"
        submitLabel={t("author.saveProposal")}
        values={v}
        onClose={onClose}
        onSaved={(value) => {
          setProposalId((value as GradeProposalRead).id);
        }}
        disabled={!scale.includes(v.value) || !validScale || !weight}
        onSubmit={() =>
          actions.proposeGrade({
            attempt_id: result.attempt_id,
            expected_attempt_revision: result.revision,
            scale,
            value: v.value,
            weight,
          })
        }
      >
        <p>
          {name}
          {", "}
          {t("activity.points", { points: result.points, total: result.max_points })}
        </p>
        <p>{t("author.proposalHint")}</p>
        <Textarea
          required
          label={t("author.scale")}
          value={v.scale}
          error={
            validScale
              ? undefined
              : t("author.invalidScale", {
                  min: scaleBounds.minItems ?? 0,
                  max: scaleBounds.maxItems ?? "∞",
                  length: fields.value.maxLength ?? "∞",
                })
          }
          onChange={(event) => set({ ...v, scale: event.target.value, value: "" })}
        />
        <Select
          label={t("author.gradeValue")}
          value={v.value}
          onValueChange={(value) => set({ ...v, value })}
        >
          <option value="">{t("author.chooseGrade")}</option>
          {[...new Set(scale)].map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </Select>
        <Input
          label={t("author.weight")}
          required
          inputMode="decimal"
          autoComplete="off"
          error={v.weight && !weight ? t("author.invalidWeight", weightDigits) : undefined}
          value={v.weight}
          onChange={(event) => set({ ...v, weight: event.target.value })}
        />
      </CommandForm>
    );
  };
  return (
    <Dialog
      open
      title={title}
      initialFocus="title"
      contentKey={gradeId || proposalId || "proposal"}
      onClose={() => (closeRef.current ?? onClose)()}
    >
      {content()}
    </Dialog>
  );
}
