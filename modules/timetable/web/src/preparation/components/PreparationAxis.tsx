import type { ReactNode } from "react";

import { PeriodAxis } from "../../grid/components/PeriodAxis";
import "../../grid/grid.css";

export function PreparationAxis({
  label,
  items,
}: {
  label: string;
  items: { id: string; position: number; caption: ReactNode }[];
}) {
  return (
    <ol className="preparation-axis" aria-label={label}>
      {items.map((item) => (
        <li key={item.id}>
          <PeriodAxis position={item.position}>{item.caption}</PeriodAxis>
        </li>
      ))}
    </ol>
  );
}
