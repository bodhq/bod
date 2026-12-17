import type { NotificationRead, WorkItem } from "@bod/api-client";

export interface NotificationPresentation {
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
