import type { NotificationRead, WorkItem } from "@bod/api-client";

export interface NotificationPresentation {
  title: (eventType: string) => string;
  href: (
    sourceType: string,
    sourceId: string,
    parameters?: NotificationRead["parameters"],
  ) => string | undefined;
  workHref?: (item: WorkItem) => string | undefined;
}
