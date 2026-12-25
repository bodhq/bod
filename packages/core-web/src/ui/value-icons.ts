import {
  BookOpen,
  CalendarDays,
  CalendarRange,
  Clock3,
  DoorOpen,
  Hash,
  LockKeyhole,
  ShieldCheck,
  Tag,
  UserRound,
  UsersRound,
} from "lucide-react";

// stejny vyznam ma v textu i ve stitku stejnou ikonu
export const kindIcons = {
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
