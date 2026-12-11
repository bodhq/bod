import { usePermissions, useQueryValue, useTranslation, ViewSwitcher } from "@bod/core";
import { BookOpen, ClipboardList, Scale } from "lucide-react";

import { AssessmentsView } from "../assessments/AssessmentsView";
import { PoliciesView } from "../policies/PoliciesView";
import { AgendaView } from "./AgendaView";
export function GradingWorkspace() {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const [area, setArea] = useQueryValue("area", "book");
  const navigation = (
    <ViewSwitcher
      label={t("pageTitle")}
      value={area}
      onChange={(value) => setArea(value, { assessment: "", grade: "" })}
      items={[
        { id: "book", title: t("gradebook"), icon: BookOpen },
        { id: "assessments", title: t("assessments"), icon: ClipboardList },
        ...(can("grading.manage") ? [{ id: "policies", title: t("policies"), icon: Scale }] : []),
      ]}
    />
  );
  if (area === "policies" && can("grading.manage")) return <PoliciesView navigation={navigation} />;
  return area === "assessments" ? (
    <AssessmentsView navigation={navigation} />
  ) : (
    <AgendaView navigation={navigation} />
  );
}
