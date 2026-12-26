import { addDays } from "@bod/core";

// API uklada prvni den mimo obdobi, ve formulari i detailu ukazujeme posledni zahrnuty den.
export function lastPeriodDay(period: { period_to: string }) {
  return addDays(period.period_to, -1);
}
