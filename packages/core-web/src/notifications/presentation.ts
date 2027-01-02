import type { NotificationRead, WorkItem } from "@bod/api-client";
import type { LucideIcon } from "lucide-react";

export interface NotificationPresentation {
  icon?: (eventType: string) => LucideIcon | undefined;
  group?: (eventType: string) => string | undefined;
  title: (eventType: string) => string;
  href: (
    sourceType: string,
    sourceId: string,
    parameters?: NotificationRead["parameters"],
    eventType?: NotificationRead["event_type"],
  ) => string | undefined;
  workHref?: (item: WorkItem) => string | undefined;
}
