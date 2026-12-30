import type { EventRead } from "@bod/api-client";
import type { ComponentType } from "react";

declare module "@bod/core" {
  interface ModuleExtensions {
    "calendar.move-preview": ComponentType<{
      eventId: string;
      occurrenceId?: string;
      starts_at: string;
      ends_at: string;
    }>;
    "calendar.teaching-impact": ComponentType<{
      event: EventRead;
      onClose?: () => void;
      onDirtyChange?: (dirty: boolean) => void;
    }>;
    "calendar.reservation-impact": ComponentType<{
      id: string;
      starts_at: string;
      ends_at: string;
    }>;
  }
}
