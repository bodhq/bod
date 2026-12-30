import { Button, DetailPopover } from "@bod/core";
import { useState } from "react";

export default function ResponsiveDetail() {
  const [expanded, setExpanded] = useState(false);
  const count = new URLSearchParams(location.search).has("short") ? (expanded ? 5 : 1) : 24;
  return (
    <DetailPopover
      title={
        expanded
          ? "Podrobnosti hodnocení samostatné práce z matematiky a výpočet výsledného průměru za druhé pololetí"
          : "Výpočet průměru"
      }
      trigger={(props) => <Button {...props}>Ukázat výpočet</Button>}
    >
      <Button onClick={() => setExpanded(!expanded)}>Změnit nadpis</Button>
      {Array.from({ length: count }, (_, i) => (
        <Button key={String(i)}>Výsledek {i + 1}</Button>
      ))}
    </DetailPopover>
  );
}
