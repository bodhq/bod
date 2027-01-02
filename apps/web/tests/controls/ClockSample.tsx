import { GlassClock, useSchoolClock } from "@bod/core";

export function ClockSample() {
  const clock = useSchoolClock(1000);
  return (
    <div className="specimen-dial">
      {clock?.now != null && (
        <GlassClock time={clock.time} second={new Date(clock.now).getSeconds()} />
      )}
    </div>
  );
}
