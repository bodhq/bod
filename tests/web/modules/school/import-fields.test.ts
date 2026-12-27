import {
  csvHeaders,
  isImportField,
  mappedFields,
  templateFields,
} from "@modules/school/student-import/model";
import { expect, it } from "vitest";

it("parses the first complete record with quoted delimiters and ignores later invalid data", () => {
  expect(csvHeaders('\uFEFFid;"příjmení; jméno";"řádek\n""dva"""\r\n"broken', "semicolon")).toEqual(
    ["id", "příjmení; jméno", 'řádek\n"dva"'],
  );
  expect(csvHeaders("first\tlast", "tab")).toEqual(["first", "last"]);
  for (const invalid of ["", "a,a", "id,  ", "id,", '"field"bad,id', '"open,id'])
    expect(csvHeaders(invalid, "comma")).toEqual([]);
});

it("keeps registry identities separate from login and guardian access fields", () => {
  expect(mappedFields("parent", true)).not.toContain("username");
  expect(mappedFields("parent", false)).toContain("username");
  expect(templateFields("parent", true)).toEqual(templateFields("person"));
  expect(templateFields("student")).toContain("username");
  expect(templateFields("parent_link")).toContain("adult_consent");
  expect(templateFields("parent_link")).not.toContain("replace_grant_id");
  expect(isImportField("replace_grant_id")).toBe(true);
  expect(isImportField("password")).toBe(false);
});
