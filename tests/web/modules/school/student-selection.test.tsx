import { StudentSelectionTable } from "@modules/school/groups/components/StudentSelectionTable";
import "@modules/school/i18n";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it } from "vitest";

import { chooseOption, render } from "../../render";

afterEach(cleanup);

const students = ["Eva", "Adam", "Petr", "Jana"].map((name, i) => ({
  id: name,
  name,
  identifier: "code-" + i,
  active: name !== "Petr",
}));
const context = {
  from: "2026-09-01",
  to: "2027-09-01",
  membershipAvailable: true,
  groups: [{ id: "art", name: "Kresba", membership_mode: "explicit" }],
  memberships: [{ student_id: "Eva", group_id: "art" }],
  enrollments: [
    { student_id: "Eva", class_id: "a", specialization_id: "music" },
    { student_id: "Adam", class_id: "b" },
    { student_id: "Petr", class_id: "a" },
    { student_id: "Jana", class_id: "a", valid_to: "2026-09-01" },
  ],
};

function Picker() {
  const [selected, onChange] = useState<string[]>([]);
  return (
    <StudentSelectionTable
      students={students}
      context={context}
      classes={[
        { id: "a", name: "1.A" },
        { id: "b", name: "1.B" },
      ]}
      specializations={[{ id: "music", name: "Hudba" }]}
      selected={selected}
      onChange={onChange}
    />
  );
}

const check = (name: RegExp) => screen.getByRole("checkbox", { name });
const press = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));

const select = (name: string, value: string) =>
  chooseOption(screen.getByRole("combobox", { name }), value);

it("preserves pupils outside the current filter when adding or removing all visible pupils", async () => {
  render(<Picker />);
  fireEvent.click(check(/Adam/));
  await select("Třída", "1.A");
  expect(screen.getByText("Vybráno mimo filtr: 1")).toBeVisible();
  fireEvent.click(check(/Vybrat filtrované/));
  expect(check(/Eva/)).toBeChecked();
  fireEvent.click(check(/Vybrat filtrované/));
  press(/Vymazat filtry/);
  expect(check(/Adam/)).toBeChecked();
  expect(check(/Eva/)).not.toBeChecked();
  fireEvent.click(check(/Jen vybrané/));
  expect(screen.queryByText("Eva")).toBeNull();
  press(/Zrušit výběr/);
  expect(screen.getByText(/Žádní žáci/)).toBeVisible();
});

it("respects enrollment boundaries and prevents bulk selection of inactive pupils", async () => {
  render(<Picker />);
  press(/Další filtry/);
  await select("Stav žáka", "Neaktivní");
  expect(check(/Petr/)).toBeDisabled();
  expect(check(/Vybrat filtrované/)).toBeDisabled();
  press(/Vymazat filtry/);
  await select("Zařazení ve školním roce", "Bez zařazení do třídy");
  fireEvent.click(check(/Jana/));
  press(/Vymazat filtry/);
  expect(screen.getByText("Vybráno mimo filtr: 1")).toBeVisible();
});

it("combines membership, specialization, search and ordering without changing selection", async () => {
  render(<Picker />);
  press(/Další filtry/);
  await select("Seřadit podle", "Třída");
  const rows = () => screen.getAllByRole("checkbox", { name: /Vybrat žáka/ });
  expect(rows()[0]).toHaveAccessibleName(/Eva/);
  fireEvent.click(check(/Sestupně/));
  expect(rows()[0]).toHaveAccessibleName(/Adam/);
  await select("Zaměření", "Hudba");
  await select("Členství ve skupině", "Kresba");
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "CODE-0" } });
  expect(rows()).toHaveLength(1);
  fireEvent.click(check(/Eva/));
  press(/Vymazat filtry/);
  press(/Odebrat filtrované/);
  expect(check(/Eva/)).not.toBeChecked();
});
