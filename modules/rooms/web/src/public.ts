import type { FieldDefinition } from "@bod/core";
import type { ComponentType, ReactNode } from "react";

declare module "@bod/core" {
  interface ModuleExtensions {
    "rooms.booking": ComponentType<RoomBookingProps>;
    "rooms.transfer-link": ComponentType<{ from: string; to?: string }>;
    "rooms.equipment-requirements": NonNullable<FieldDefinition["control"]>;
  }
}

export interface RoomBookingProps {
  available: boolean;
  showUnavailableReason?: boolean;
  interval: { starts_at: string; ends_at: string } | null;
  onSaved: () => void;
  children: (action?: (roomId: string) => ReactNode) => ReactNode;
}
