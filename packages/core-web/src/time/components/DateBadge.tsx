import { Badge } from "../../ui/feedback/Badge";
import { DateText } from "./DateText";

// kratke datum; kontext a presny cas zustavaji v tooltipu
// pro doplnkove datum, hlavni datum vypis pres DateText.
export function DateBadge({
  value,
  label,
  variant,
}: {
  value: string;
  label?: string;
  variant?: "soft" | "plain";
}) {
  return (
    <Badge kind="date" variant={variant}>
      <DateText value={value} label={label} />
    </Badge>
  );
}
