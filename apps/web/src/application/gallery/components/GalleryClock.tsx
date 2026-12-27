import { GlassClock, useSchoolClock } from "@bod/core";

export function GalleryClock() {
  const clock = useSchoolClock(1000);
  return (
    <div className="gallery-dial">
      {clock?.now != null && (
        <GlassClock time={clock.time} second={new Date(clock.now).getSeconds()} />
      )}
    </div>
  );
}
