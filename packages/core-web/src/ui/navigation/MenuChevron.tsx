import { ChevronDown } from "lucide-react";

// na konci spoustece nabidky, smer urcuje aria-expanded na rodici
export function MenuChevron() {
  return <ChevronDown size={18} className="ui-menu-chevron" aria-hidden="true" />;
}
