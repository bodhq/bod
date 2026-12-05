export function RoleHelp({ context, permissions }: { context: string; permissions: string[] }) {
  if (!permissions.includes("attendance.excuse")) return null;
  return (
    <div className="ui-stack">
      <p>
        Omlouvání vlastní třídy vyžaduje identitu „Učitel“ a přiřazení účtu jako třídního učitele v
        evidenci Škola → Třídy. Rozsah se ověřuje podle zařazení žáka v den absence.
      </p>
      {context !== "teacher" && <p role="status">Pro třídního učitele zvolte identitu „Učitel“.</p>}
      <p>
        Pro běžnou práci třídního přidejte také čtení třídnice. Správa všech zápisů rozšiřuje
        přístup na celou školu.
      </p>
    </div>
  );
}
