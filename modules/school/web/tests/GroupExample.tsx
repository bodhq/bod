import { MasterDetail, Panel } from "@bod/core";
import { useState } from "react";

import { GroupDirectory } from "../src/groups/components/GroupDirectory";
import { GroupRelations } from "../src/groups/components/GroupRelations";
import "../src/i18n";

const directory = ["1.A", "1.A / A", "1.A / B"].map((name, index) => ({
  id: String(index),
  category: undefined,
  name,
  label: name,
  wholeClass: index === 0,
  source: "1.A",
  count: 2,
}));
const roster = new Map(
  ["A", "B"].map((id) => [id, { id, name: `Test ${id}`, identifier: `ID-${id}`, active: true }]),
);

export default function GroupExample() {
  const [id, select] = useState("");
  const active = id || "0";
  return (
    <MasterDetail
      active={!!id}
      detailKey={active}
      navigation={
        <Panel stack="compact">
          <GroupDirectory entries={directory} selected={active} onSelect={select} />
        </Panel>
      }
    >
      <GroupRelations
        key={active}
        model={{
          selected: {
            id: active,
            membership_mode: active === "0" ? "class_enrollment" : "explicit",
          },
          memberIds: [...roster.keys()],
          directory,
          scope: null,
          context: {
            groups: [],
            memberships: [],
            enrollments: [],
            from: "2026-09-01",
            to: "2027-06-30",
            membershipAvailable: true,
          },
          students: { allowed: true, ready: true, error: undefined, retry: () => {}, roster },
        }}
      />
    </MasterDetail>
  );
}
