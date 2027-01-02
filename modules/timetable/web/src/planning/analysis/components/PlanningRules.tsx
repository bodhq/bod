import { InfoSection, useTranslation } from "@bod/core";
import { CircleAlert, ShieldCheck } from "lucide-react";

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
    <>
      <InfoSection
        title={t("analysis.checkedRules")}
        icon={<ShieldCheck size={18} />}
        items={checked.map((code) => ({ key: code, content: label(code) }))}
      />
      <InfoSection
        title={t("analysis.unsupportedRules")}
        icon={<CircleAlert size={18} />}
        items={unsupported.map((code) => ({ key: code, content: label(code) }))}
      />
    </>
  );
}
