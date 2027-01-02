import type { FrontendModule, ModuleDefinition } from "./contracts";

import { type ComponentType, lazy, Suspense } from "react";

import { LoadingState } from "../ui/feedback/LoadingState";

// registrace a rozsireni jsou dostupne hned, obrazovka az po kontrole opravneni
export function modulePage(
  { navigation, loading: Placeholder }: ModuleDefinition,
  load: () => Promise<ComponentType>,
): FrontendModule["pages"][number] {
  const View = lazy(async () => ({ default: await load() }));
  function ModulePage() {
    return (
      <Suspense fallback={<LoadingState placeholder={<Placeholder />} />}>
        <View />
      </Suspense>
    );
  }
  return { path: navigation.href, component: ModulePage };
}
