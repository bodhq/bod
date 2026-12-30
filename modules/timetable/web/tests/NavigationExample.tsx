import {
  ChoiceGroup,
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
  togglePanel: "Přepnout panel",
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
  if (location.search === "?groups") {
    const grouped = items.map((item, index) => ({
      ...item,
      group: index < 2 ? "Výuka" : "Organizace",
    }));
    return (
      <div className="app-shell">
        <aside className="app-sidebar" data-collapsed={expanded}>
          <NavList items={grouped} ariaLabel="Sidebar" isMinimized={expanded} />
        </aside>
        <button type="button" onClick={() => setExpanded(!expanded)}>
          {sample.togglePanel}
        </button>
      </div>
    );
  }
  return (
    <div className="ui-stack planner-workspace">
      <NavList items={items} orientation="horizontal" ariaLabel="Navigation" />
      <RecordCatalogProvider catalog={{ resources: [], workflows: [] }}>
        <PlannerNavigation
          step={step}
          yearLabel={sample.year}
          planLabel={sample.plan}
          versionLabel={usesPlannerVersion(step) ? sample.version : undefined}
          go={setStep}
          version={step === "review" ? { id: "test", status: "published" } : undefined}
        >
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
