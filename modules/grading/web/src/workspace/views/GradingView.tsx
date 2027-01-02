import { ModuleLayout, ViewSwitcher } from "@bod/core";

import { AssessmentsView } from "../../assessments/views/AssessmentsView";
import { ClassificationView } from "../../classification/views/ClassificationView";
import { GradebookView } from "../../gradebook/views/GradebookView";
import { PoliciesView } from "../../policies/views/PoliciesView";
import { useGradingNavigation } from "../hooks/useGradingNavigation";

export function GradingView() {
  const { selected, navigation, contentKey } = useGradingNavigation();
  return (
    <ModuleLayout
      title={navigation.label}
      navigation={<ViewSwitcher {...navigation} />}
      contentKey={contentKey}
    >
      {selected === "classification" ? (
        <ClassificationView />
      ) : selected === "policies" ? (
        <PoliciesView />
      ) : selected === "assessments" ? (
        <AssessmentsView />
      ) : (
        <GradebookView />
      )}
    </ModuleLayout>
  );
}
