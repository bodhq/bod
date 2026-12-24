import { LoadingState, ModuleLayout, ViewSwitcher } from "@bod/core";

import { useGradingNavigation } from "../hooks/useGradingNavigation";

export function GradingLoadingView() {
  const { navigation } = useGradingNavigation();
  return (
    <ModuleLayout title={navigation.label} navigation={<ViewSwitcher {...navigation} />}>
      <LoadingState />
    </ModuleLayout>
  );
}
