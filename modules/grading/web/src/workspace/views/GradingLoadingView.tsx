import { LoadingState, ModuleLayout, ViewSwitcher } from "@bod/core";

import { GradebookPlaceholder } from "../../gradebook/components/GradebookPlaceholder";
import { useGradingNavigation } from "../hooks/useGradingNavigation";

export function GradingLoadingView() {
  const { navigation, selected, contentKey } = useGradingNavigation();
  return (
    <ModuleLayout
      contentKey={contentKey}
      title={navigation.label}
      navigation={<ViewSwitcher {...navigation} />}
    >
      {selected === "book" ? <GradebookPlaceholder /> : <LoadingState layout="detail" />}
    </ModuleLayout>
  );
}
