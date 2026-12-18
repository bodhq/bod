import type { SchoolPlan } from "../school-plan";
import type { SchoolAreaTarget } from "./SchoolAreaDialog";

import { Button, EmptyState, RecordRow, Select, useTranslation, ValueText } from "@bod/core";
import { useState } from "react";

import { displayCost } from "../../transfers/connections";

export function BuildingLinks({
  plan,
  disabled,
  onEdit,
  onChange,
}: {
  plan: SchoolPlan;
  disabled: boolean;
  onEdit: (target: SchoolAreaTarget) => void;
  onChange: (plan: SchoolPlan) => void;
}) {
  const { t } = useTranslation("rooms");
  const [origin, choose] = useState("");
  const from = plan.buildings.find((b) => b.id === origin) ?? plan.buildings[0];
  if (!from || plan.buildings.length < 2) return <EmptyState title={t("plan.chooseStart")} />;
  const links = new Map(
    plan.links
      .filter((l) => l.from === from.id || l.to === from.id)
      .map((l) => [l.from === from.id ? l.to : l.from, l]),
  );
  return (
    <div className="ui-stack">
      <div className="school-plan-tools">
        <Select searchable label={t("plan.linkOrigin")} value={from.id} onValueChange={choose}>
          {plan.buildings.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
        <Button
          variant="secondary"
          disabled={disabled}
          onClick={() => onEdit({ kind: "betweenBuildings" })}
        >
          {t("plan.betweenBuildings", { cost: displayCost(plan.betweenBuildings) })}
        </Button>
      </div>
      <ul className="ui-plain-list" aria-label={t("plan.buildingLinks")}>
        {plan.buildings
          .filter((b) => b !== from)
          .map((to) => {
            const link = links.get(to.id);
            return (
              <RecordRow
                key={to.id}
                title={to.name}
                metadata={
                  <>
                    <ValueText>
                      {t("plan.cost", { cost: displayCost(link?.cost ?? plan.betweenBuildings) })}
                    </ValueText>
                    <ValueText>{t(link ? "plan.customRule" : "plan.defaultRule")}</ValueText>
                  </>
                }
                actions={
                  <div className="page-actions">
                    {link && (
                      <Button
                        variant="secondary"
                        disabled={disabled}
                        onClick={() =>
                          onChange({ ...plan, links: plan.links.filter((l) => l !== link) })
                        }
                      >
                        {t("plan.restoreRule")}
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      disabled={disabled}
                      onClick={() => onEdit({ kind: "link", from: from.id, to: to.id })}
                    >
                      {t("plan.editLink")}
                    </Button>
                  </div>
                }
              />
            );
          })}
      </ul>
    </div>
  );
}
