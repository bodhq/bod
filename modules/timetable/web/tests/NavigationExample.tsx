import {
  ChoiceGroup,
  NavigationButton,
  NavList,
  RecordCatalogProvider,
  Select,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { CalendarDays } from "lucide-react";
import { useState } from "react";

import "../src/i18n";
import "../src/planning/editor/styles.css";
import { PlannerNavigation } from "../src/workspace/components/PlannerNavigation";
import { usesPlannerVersion } from "../src/workspace/planner-navigation";
import "../src/workspace/visuals.css";

const sample = {
  year: "2026/2027",
  yearLabel: "Year",
  filters: "Filters",
  planLabel: "Plan",
  plan: "Technické lyceum, dlouhý název plánu",
  version: "Benchmark, prázdné plátno",
};

export default function NavigationExample() {
  const [step, setStep] = useState("prepare");
  const [expanded, setExpanded] = useState(false);
  const items = ["prepare", "versions", "review"].map((id) => ({
    title: id,
    href: `/app/dev/ui?step=${id}`,
    icon: CalendarDays,
    isActive: () => id === step,
  }));
  return (
    <div className="ui-stack planner-workspace">
      <NavList items={items} orientation="horizontal" ariaLabel="Navigation" />
      <RecordCatalogProvider catalog={{ resources: [], workflows: [] }}>
        <PlannerNavigation
          step={step}
          go={setStep}
          version={step === "review" ? { id: "test", status: "published" } : undefined}
        >
          <NavigationButton
            className="planner-context-switch"
            size="default"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            <span>{sample.year}</span>
          </NavigationButton>
          <div className="planner-context-selectors ui-filter-surface">
            <Select aria-label={sample.yearLabel} value="year" onValueChange={() => {}}>
              <option value="year">{sample.year}</option>
            </Select>
            <Select aria-label={sample.planLabel} value="plan" onValueChange={() => {}}>
              <option value="plan">{sample.plan}</option>
            </Select>
            {usesPlannerVersion(step) && (
              <ValueGroup className="planner-current-plan">
                <ValueText emphasis>{sample.version}</ValueText>
              </ValueGroup>
            )}
          </div>
        </PlannerNavigation>
      </RecordCatalogProvider>
      <aside className="app-sidebar">
        <NavList items={items} ariaLabel="Sidebar" />
      </aside>
      <ChoiceGroup
        variant="filter"
        label={sample.filters}
        value={step}
        onChange={setStep}
        options={items.map(({ title }) => ({ value: title, label: title }))}
      />
    </div>
  );
}
