import { Button, Dialog, FormActions, RecordSourceSelect } from "@bod/core";
import { useState } from "react";

const records = Array.from({ length: 53 }, (_, index) => ({
  sourceId: String(index),
  title: `Rozpočet školního výletu ${index + 1}`,
  description: "Matematika, 1.A",
}));

export default function ResponsiveSource() {
  const [ready, setReady] = useState(false);
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(true);
  return (
    <Dialog open={open} size="compact" title="Úkol" onClose={() => setOpen(false)}>
      {ready ? (
        <RecordSourceSelect
          options={records}
          sourceIds={records.map((r) => r.sourceId)}
          label="Úkol"
          value={value}
          onChange={(record) => setValue(record?.sourceId ?? "")}
        />
      ) : (
        <Button onClick={() => setReady(true)}>Načíst úkoly</Button>
      )}
      <FormActions
        onCancel={() => setOpen(false)}
        submitLabel="Přiložit ke zprávě"
        onSubmit={() => setOpen(false)}
        disabled={!value}
      />
    </Dialog>
  );
}
