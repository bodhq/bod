import { expect, it } from "vitest";

import {
  duplicates,
  inspectSource,
  inspectUI,
  locations,
} from "../../../apps/web/config/ui-structure";

it("keeps native fields in shared form primitives and rejects copied JSX trees", () => {
  const { items, nativeFields } = inspectUI();
  expect(items.length).toBeGreaterThan(0);
  expect(nativeFields).toEqual([]);
  expect(duplicates(items, "exact").map(locations)).toEqual([]);
}, 30000);

it("distinguishes copies from similar layouts without treating expressions as text", () => {
  const example = "<Panel><Row><Label/><Value data={first}/></Row><Button/></Panel>";
  const a = inspectSource("a.tsx", example);
  const b = inspectSource("b.tsx", example.replace("first", "second"));
  expect(duplicates([...a.items, ...b.items], "shape")).toHaveLength(1);
  expect(duplicates([...a.items, ...b.items], "exact")).toHaveLength(0);
  expect(duplicates([...a.items, ...inspectSource("b.tsx", example).items], "exact")).toHaveLength(
    1,
  );
  const sameFile = inspectSource("local.tsx", `const left = ${example}; const right = ${example};`);
  expect(duplicates(sameFile.items, "exact")).toHaveLength(1);
  expect(duplicates([...a.items, ...a.items], "exact")).toHaveLength(0);
});

it("checks actual tags and allows native fields in the implementation layer", () => {
  const code =
    'const note = "<input />"; const x = <><Input/><input type="file"/><textarea/><select/></>';
  expect(inspectSource("modules/demo/test.tsx", code).nativeFields).toHaveLength(3);
  expect(inspectSource("packages/core-web/src/ui/forms/demo.tsx", code).nativeFields).toEqual([]);
});
