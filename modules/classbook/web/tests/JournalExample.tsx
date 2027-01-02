import { Panel } from "@bod/core";
import { useState } from "react";

import "../src/i18n";
import { JournalHeader } from "../src/journal/components/JournalHeader";
import { LessonPicker } from "../src/journal/components/JournalLessons";
import "../src/workspace/styles.css";

const groups = [
  { id: "a", name: "1.A" },
  { id: "b", name: "1.B" },
];

export default function JournalExample() {
  const [day, setDay] = useState("2026-09-10");
  const [scope, setScope] = useState("school");
  const [group, setGroup] = useState("a");
  const [status, setStatus] = useState("all");
  const [selected, select] = useState("a");
  const lessons = groups
    .map(({ id, name }, index) => ({
      key: id,
      group: name,
      teacher: scope === "school" ? "Test A" : "",
      subject: index ? "Čeština" : "Matematika",
      period: index ? "09:00–09:45" : "08:00–08:45",
      status: index ? "K zápisu" : "Podepsáno",
      signed: !index,
    }))
    .filter((row) => status === "all" || !row.signed);
  return (
    <section className="lesson-journal">
      <div className="ui-split journal-workbench">
        <Panel scrollable="pane" as="div" className="journal-context ui-context-pane" data-sticky>
          <JournalHeader
            day={day}
            onChange={setDay}
            filters={{
              schoolScope: scope === "school",
              onScope: setScope,
              groups,
              group,
              onGroup: setGroup,
              unfinishedOnly: status === "open",
              onStatus: setStatus,
              completed: 1,
              total: 2,
            }}
          />
          <LessonPicker
            lessons={lessons}
            value={status === "open" ? "b" : selected}
            onChange={select}
          />
        </Panel>
        <output>{[day, scope, group, status].join(" ")}</output>
      </div>
    </section>
  );
}
