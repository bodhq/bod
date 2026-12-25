import type { ComponentPropsWithoutRef } from "react";

import {
  BookOpen,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  Circle,
  CircleAlert,
  Clock3,
  DoorOpen,
  Hash,
  Info,
  LockKeyhole,
  ShieldCheck,
  Tag,
  TriangleAlert,
  UserRound,
  UsersRound,
} from "lucide-react";

import { cn } from "../../utils";
import { Tooltip } from "../overlays/Tooltip";

const kindIcons = {
  date: CalendarDays,
  time: Clock3,
  week: CalendarRange,
  group: UsersRound,
  room: DoorOpen,
  person: UserRound,
  role: ShieldCheck,
  count: Hash,
  subject: BookOpen,
  code: Hash,
  locked: LockKeyhole,
  label: Tag,
};

const statusIcons = {
  neutral: Circle,
  success: CheckCircle2,
  warning: TriangleAlert,
  danger: CircleAlert,
  info: Info,
};

export type BadgeKind = keyof typeof kindIcons | "status";

export function Badge({
  title,
  tone = "neutral",
  variant = "soft",
  kind,
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<"span"> & {
  tone?: "neutral" | "success" | "warning" | "danger" | "info";
  variant?: "soft" | "plain";
  kind?: BadgeKind;
}) {
  const resolvedKind = kind ?? (tone === "neutral" ? "label" : "status");
  const Icon = resolvedKind === "status" ? statusIcons[tone] : kindIcons[resolvedKind];
  return (
    <Tooltip label={title ?? (typeof children === "string" ? children : undefined)}>
      <span
        {...props}
        className={cn("ui-badge", className)}
        data-tone={tone}
        data-variant={variant}
        data-kind={resolvedKind}
      >
        <span className="ui-badge-icon" aria-hidden="true">
          <Icon />
        </span>
        <span className="ui-badge-label">{children}</span>
      </span>
    </Tooltip>
  );
}

export function BadgeGroup({ className, ...props }: ComponentPropsWithoutRef<"span">) {
  return <span {...props} className={cn("ui-badge-group", className)} />;
}
