import snapshot from "./community.json";
import { communityIndex, moduleReleases } from "./community-index";
import groups from "./plans.json";

type Purpose = keyof typeof groups;
type PlanId = { [K in Purpose]: keyof (typeof groups)[K] }[Purpose];

export const index = communityIndex(snapshot);
export const releases = moduleReleases(index);

// po prvnim vydani zustane pod puvodnim odkazem historie vcetne stazeni
export const plans = (Object.keys(groups) as Purpose[]).flatMap((purpose) =>
  Object.entries(groups[purpose])
    .filter(([id]) => !releases.has(id))
    .map(([id, name]) => ({ id: id as PlanId, name, purpose })),
);
