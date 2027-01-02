import { NavigationButton, useExtension, usePermissions } from "@bod/core";
import { useState } from "react";

export function AssignmentGradeButton({ id, children }: { id: string; children: string }) {
  const Detail = useExtension("assignments.grade-detail");
  const can = usePermissions();
  const [open, setOpen] = useState(false);
  if (!Detail || !can("grading.read")) return null;
  return (
    <>
      <NavigationButton size="default" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {children}
      </NavigationButton>
      {open && <Detail id={id} onClose={() => setOpen(false)} />}
    </>
  );
}
