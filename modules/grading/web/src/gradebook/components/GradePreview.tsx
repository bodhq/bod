import type { GradeRead } from "@bod/api-client";
import type { ComponentProps } from "react";

import {
  Badge,
  Button,
  DateText,
  DetailList,
  DetailPopover,
  ErrorState,
  LoadingState,
  NavigationButton,
  SelectionButton,
  TextContent,
  toast,
  useAuthUser,
  usePermissions,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { ChevronRight } from "lucide-react";

import { useGradeAverage } from "../../assessments/components/GradeAverage";
import { formatShare, formatWeight, useGradeLabel } from "../../assessments/components/GradeWeight";
import { useGradeActions } from "../api";

type Props = Omit<ComponentProps<typeof SelectionButton>, "selected" | "onClick" | "ref"> & {
  grade: GradeRead;
  student?: string;
  onOpen: () => void;
};

export function GradePreview({ grade, student, onOpen, ...button }: Props) {
  const { t } = useTranslation("grading");
  return (
    <DetailPopover
      title={grade.assessment_title || grade.subject_name || t("pageTitle")}
      trigger={(props) => (
        <SelectionButton {...button} {...props} selected={props["aria-expanded"]} />
      )}
    >
      <PreviewBody grade={grade} student={student} onOpen={onOpen} />
    </DetailPopover>
  );
}

function PreviewBody({ grade, student, onOpen }: Pick<Props, "grade" | "student" | "onOpen">) {
  const { t, i18n } = useTranslation("grading");
  const user = useAuthUser();
  const can = usePermissions();
  const actions = useGradeActions();
  const publishable =
    grade.status === "draft" &&
    can("grading.write") &&
    (user?.id === grade.created_by || can("grading.manage"));
  const label = useGradeLabel();
  const average = useGradeAverage(grade, grade.status === "published");
  const row = average.data?.contributions.find((item) => item.grade_id === grade.id);
  const total =
    average.data?.contributions.reduce((sum, item) => sum + Number(item.weight), 0) ?? 0;
  const name = student || grade.student_name;
  return (
    <>
      <ValueGroup>
        {name && <ValueText kind="person">{name}</ValueText>}
        {grade.assessment_title && grade.subject_name && (
          <ValueText kind="subject">{grade.subject_name}</ValueText>
        )}
        <DateText value={grade.graded_on} />
        <Badge kind="status" tone={grade.status === "draft" ? "info" : "neutral"}>
          {t(grade.status)}
        </Badge>
      </ValueGroup>
      <DetailList
        layout="summary"
        items={[
          {
            key: "mark",
            label: t("singleMark"),
            value: <strong className="grading-preview-mark">{grade.value}</strong>,
          },
          { key: "weight", label: t("weight"), value: formatWeight(grade.weight) },
          ...(row && total > 0
            ? [
                {
                  key: "share",
                  label: t("averageShare"),
                  value: formatShare(Number(row.weight), total, i18n.language),
                },
              ]
            : []),
          ...(grade.teacher_name
            ? [
                {
                  key: "teacher",
                  kind: "person" as const,
                  label: t("teacher"),
                  value: grade.teacher_name,
                },
              ]
            : []),
        ]}
      />
      {grade.comment && <TextContent>{grade.comment}</TextContent>}
      {grade.status === "published" &&
        (average.isPending ? (
          <LoadingState layout="inline" />
        ) : average.isError ? (
          <ErrorState error={average.error} onRetry={average.refetch} />
        ) : !row ? (
          <p>
            {t(
              average.data.exclusions?.[grade.id] === "replaced"
                ? "replacedMark"
                : grade.scale_values?.[grade.value] == null
                  ? "noNumericValue"
                  : "gradeNotCounted",
            )}
          </p>
        ) : String(row.numeric_value) !== grade.value ? (
          <p>{label(row.value, row.numeric_value)}</p>
        ) : null)}
      {grade.assessment_id && <p>{t("sharedGrade")}</p>}
      {actions.isError && <ErrorState error={actions.error} />}
      {publishable && (
        <Button
          isLoading={actions.isPending}
          disabled={actions.isSuccess}
          onClick={() => {
            void actions
              .publish(grade.id, { expected_revision: grade.revision })
              .then(() => toast.success(t("published")))
              .catch(() => {});
          }}
        >
          {t(actions.isSuccess ? "published" : "publish")}
        </Button>
      )}
      <NavigationButton
        className="grading-options-link"
        disabled={actions.isPending}
        size="default"
        onClick={onOpen}
      >
        {t("fullGrade")}
        <ChevronRight aria-hidden="true" size={16} />
      </NavigationButton>
    </>
  );
}
