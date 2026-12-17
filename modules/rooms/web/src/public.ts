import type { ReactNode } from "react";

export interface RoomBookingProps {
  available: boolean;
  interval: { starts_at: string; ends_at: string } | null;
  onSaved: () => void;
  children: (action?: (roomId: string) => ReactNode) => ReactNode;
}
