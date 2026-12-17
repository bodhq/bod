import type { ConfigurationRead } from "@bod/api-client";

import { create } from "zustand";

import { setSchoolTimeZone } from "../time/school";

export { schoolTimeZone } from "../time/school";

export const useSchoolConfiguration = create<{ value: ConfigurationRead | null }>(() => ({
  value: null,
}));

useSchoolConfiguration.subscribe(({ value }) => {
  setSchoolTimeZone(value?.timezone ?? "Europe/Prague");
});
