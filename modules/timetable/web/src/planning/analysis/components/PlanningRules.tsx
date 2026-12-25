import { DisclosureSummary, useTranslation } from "@bod/core";

import { cs as analysisCs } from "../../../i18n/planning/analysis";

// pro pravidla planu, jednotliva poruseni zobraz pres PlanningIssues.
export function PlanningRules({
  checked = [],
  unsupported = [],
}: {
  checked?: string[];
  unsupported?: string[];
}) {
  const { t } = useTranslation("timetable");
  const label = (code: string) =>
    `rule.${code}` in analysisCs
      ? t(`rule.${code}` as "rule.workloads")
      : t("commands.unknownRule", { code });
  return (
    <details>
      <DisclosureSummary>
        {t(checked.length || !unsupported.length ? "analysis.rules" : "analysis.unsupportedRules")}
      </DisclosureSummary>
      <div className="ui-stack">
        {!!checked.length && (
          <>
            <p>{t("analysis.checkedRules")}</p>
            <ul>
              {checked.map((code) => (
                <li key={code}>{label(code)}</li>
              ))}
            </ul>
          </>
        )}
        {!!unsupported.length && (
          <>
            {!!checked.length && <p>{t("analysis.unsupportedRules")}</p>}
            <ul>
              {unsupported.map((code) => (
                <li key={code}>{label(code)}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </details>
  );
}
