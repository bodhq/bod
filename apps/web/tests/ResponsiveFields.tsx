import { Button, DateTimePicker, Select, Stack, Textarea } from "@bod/core";
import { useState } from "react";

export default function ResponsiveFields() {
  const [group, setGroup] = useState("1");
  const [date, setDate] = useState("2026-12-29T08:30:00Z");
  const [text, setText] = useState("Řádek\n".repeat(12));
  if (location.search === "?text")
    return (
      <Stack>
        <Textarea
          label="Text pravidel"
          rows={3}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Button onClick={() => setText("Krátký text")}>Zkrátit</Button>
      </Stack>
    );
  return (
    <Stack>
      <DateTimePicker label="Začátek" value={date} onChange={setDate} />
      <Select searchable label="Třída" value={group} onValueChange={setGroup}>
        {["1", "2", "3", "4", "5", "6", "7"].map((item) => (
          <option key={item} value={item}>
            {item}.A
          </option>
        ))}
      </Select>
    </Stack>
  );
}
