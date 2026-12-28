import type { SubstitutionPreview } from "@bod/api-client/types.gen";

import { SupportingText, useTranslation } from "@bod/core";

import { blockerDetails } from "../../reasons";

export function SubstitutionBlockers({
  preview,
  names,
  hasBlockCorrection,
}: {
  preview: SubstitutionPreview;
  names: Record<string, Record<string, string>>;
  hasBlockCorrection: boolean;
}) {
  const { t } = useTranslation("timetable");
  const reasons = blockerDetails(preview, names).filter(
    ({ code }) => !hasBlockCorrection || code !== "block_substitution",
  );
  return (
    <div role="alert" className="ui-stack" data-compact="true">
      <strong>{t("substitute.blocked")}</strong>
      {reasons.length ? (
        <ul>
          {reasons.map(({ code, title, labels }) => (
            <li key={code}>
              {labels.length
                ? t("substitute.blockingResource", { reason: t(title), names: labels.join(", ") })
                : t(title)}
              {code === "consecutive_substitution" && (
                <SupportingText>{t("substitute.consecutiveHint")}</SupportingText>
              )}
            </li>
          ))}
        </ul>
      ) : (
        !hasBlockCorrection && <p>{t("substitute.cannotSave")}</p>
      )}
    </div>
  );
}
