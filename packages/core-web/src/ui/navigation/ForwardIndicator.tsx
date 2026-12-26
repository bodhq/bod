import { ChevronRight } from "lucide-react";

// pro prechod na dalsi uroven, rozbaleni na miste patri DisclosureSummary
export function ForwardIndicator({ className }: { className?: string }) {
  return <ChevronRight className={className} size={18} strokeWidth={2.25} aria-hidden="true" />;
}
