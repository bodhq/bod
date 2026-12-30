import { Badge, Button, Dialog, standaloneLabel, usePointerDrag } from "@bod/core";
import { useState } from "react";

import "../../../modules/communication/web/src/conversations/rows.css";
import "../../../modules/forms/web/src/i18n";
import { FormsLoadingView } from "../../../modules/forms/web/src/workspace/views/FormsLoadingView";
import { ThemeChoice } from "../../../packages/core-web/src/appearance/components/ThemeChoice";
import { CommandPalette } from "../../../packages/core-web/src/ui/overlays/CommandPalette";
import "../src/application/i18n";
import { DaySchedule } from "../src/application/overview/components/DaySchedule";
import "../src/application/overview/overview.css";

const subjects = ["Matematika", "Fyzika"];
const lessons = subjects.map((title, i) => ({
  id: String(i),
  title,
  starts: i ? "2026-09-07T08:55:00+02:00" : "2026-09-07T08:00:00+02:00",
  ends: i ? "2026-09-07T09:40:00+02:00" : "2026-09-07T08:45:00+02:00",
  room: i ? "A12" : "204",
  changed: !i,
}));
const tools = ["Paleta", "Náhled", "Rozvrh", "Podklady", "Zvonění", "Den"] as const;

export default function VisualWorkspace() {
  const [active, setActive] = useState("");
  const close = () => setActive("");
  if (location.search.includes("cursor-test")) return <CursorTest />;
  if (location.search.includes("forms-loading")) return <FormsLoadingView />;
  return (
    <main className="ui-stack">
      <ThemeChoice compact />
      <output
        hidden
        data-labels={JSON.stringify([
          standaloneLabel("uzamčený", "cs"),
          standaloneLabel("selected plan", "en"),
          standaloneLabel("MŠMT", "cs"),
        ])}
      />
      <DaySchedule
        day="2026-09-07"
        title={tools[5]}
        now={Date.parse("2026-09-07T08:15:00+02:00")}
        state={{ status: "ready", refreshing: false, data: lessons }}
      />
      {(["neutral", "success", "info", "warning", "danger"] as const).map((tone) => (
        <Badge key={tone} tone={tone} kind="status">
          {tone}
        </Badge>
      ))}
      <div className="communication-conversations">
        <div className="communication-pending-row">
          <span className="ui-skeleton" data-variant="avatar" />
        </div>
      </div>
      <Button onClick={() => setActive("commands")}>{tools[0]}</Button>
      <Button variant="secondary" onClick={() => setActive("preview")}>
        {tools[1]}
      </Button>
      {active === "commands" && (
        <CommandPalette
          open
          pending={false}
          onClose={close}
          groups={[
            {
              title: tools[2],
              items: [
                {
                  id: "plan",
                  title: tools[3],
                  run: close,
                  sections: [
                    {
                      title: tools[3],
                      items: [{ id: "bell", title: tools[4], run: close }],
                    },
                  ],
                },
              ],
            },
          ]}
        />
      )}
      {active === "preview" && (
        <Dialog open size="viewer" title={tools[1]} onClose={close} showCancel>
          <div className="permanent-sheet">{subjects[0]}</div>
        </Dialog>
      )}
    </main>
  );
}

function CursorTest() {
  const drag = usePointerDrag();
  const [placed, setPlaced] = useState(false);
  return (
    <main className="ui-stack">
      <button
        type="button"
        data-drag-source
        onPointerDown={(event) => drag.start(event, {}, "Přesun")}
      >
        Zdroj
      </button>
      <input aria-label="Text" />
      <button type="button" disabled aria-busy="true">
        Čekání
      </button>
      <button type="button" ref={drag.target(() => ({ problem: "Nelze" }))}>
        Zákaz
      </button>
      <button type="button" ref={drag.target(() => ({ onPlace: () => setPlaced(true) }))}>
        {placed ? "Hotovo" : "Cíl"}
      </button>
    </main>
  );
}
