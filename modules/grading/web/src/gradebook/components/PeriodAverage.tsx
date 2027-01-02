import type { GradeRead } from "@bod/api-client";

import { DetailPopover, LoadingState, NavigationButton, useTranslation } from "@bod/core";
import { CircleHelp } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useGradeAverage } from "../../assessments/components/GradeAverage";
import { GradePeriodText } from "../../assessments/components/GradePeriodText";
import { AverageBreakdown } from "./AverageBreakdown";

export function PeriodAverage({
  grade,
  records,
  student,
  showPeriod,
  disabled,
}: {
  grade: GradeRead;
  records: GradeRead[];
  student: string;
  showPeriod: boolean;
  disabled: boolean;
}) {
  const { t, i18n } = useTranslation("grading");
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const target = ref.current;
    if (!target || !window.IntersectionObserver) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver((entries) =>
      setVisible(entries.some((entry) => entry.isIntersecting)),
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, []);
  const query = useGradeAverage(grade, visible);
  const data = query.data;
  const value =
    data?.average == null
      ? t("averageNotAvailable")
      : new Intl.NumberFormat(i18n.language, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(Number(data.average));
  return (
    <div ref={ref}>
      <DetailPopover
        title={student}
        trigger={(props) => (
          <NavigationButton
            {...props}
            disabled={disabled}
            size="default"
            className="grading-average-cell"
            title={
              data && data.average == null
                ? [value, t("averageDetail")].join(" · ")
                : t("averageDetail")
            }
            aria-description={[student, t("weightedAverage"), t("averageDetail")].join(" · ")}
          >
            {showPeriod && (
              <small>
                <GradePeriodText grade={grade} />
              </small>
            )}
            {query.isError ? (
              <small>{t("averageNotAvailable")}</small>
            ) : !data ? (
              <LoadingState layout="inline" />
            ) : data.average == null ? (
              <span>
                <CircleHelp size={16} aria-hidden="true" />
                <span className="sr-only">{value}</span>
              </span>
            ) : (
              <span>{value}</span>
            )}
          </NavigationButton>
        )}
      >
        <AverageBreakdown grade={grade} records={records} />
      </DetailPopover>
    </div>
  );
}
