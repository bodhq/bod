import { Panel, Stack } from "@bod/core";

import { Distribution } from "../src/application/overview/widgets/Distribution";
import "../src/application/overview/widgets/widgets.css";

export default function WidgetCharts() {
  return (
    <Stack>
      {(["ring", "stacked"] as const).map((mode) => (
        <Panel key={mode} surface="card" className="overview-widget" stack="compact">
          <h2>Rezervace</h2>
          <Distribution
            mode={mode}
            groups={[
              ["Tělocvična", 5],
              ["Hudebna", 3],
              ["Jazyková učebna", 2],
            ]}
            total={10}
          />
        </Panel>
      ))}
    </Stack>
  );
}
