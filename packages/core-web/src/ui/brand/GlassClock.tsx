import { memo, useId } from "react";

// geometrie podle dial.glsl. tri drahy rysek zustavaji stejne pri pohybu rucicek.
function makeMarks() {
  const paths = ["", "", ""];
  for (let i = 0; i < 180; i++) {
    const angle = (i * Math.PI) / 90;
    const tail = (1.087 - i / 180) % 1;
    const crest = Math.exp(-((tail * 5.7) ** 2)) + Math.exp(-(((1 - tail) * 19) ** 2));
    const reach = 54 * crest + 4.5 * (1 + Math.cos(angle * 12));
    const level = i % 15 === 0 ? 2 : i % 3 === 0 ? 1 : 0;
    const inner = level === 2 ? 372 - reach * 0.66 : level === 1 ? 390 - reach : 427 - reach;
    const point = (r: number) =>
      `${(Math.sin(angle) * r).toFixed(2)} ${(-Math.cos(angle) * r).toFixed(2)}`;
    paths[level] += `M${point(460)}L${point(inner)}`;
  }
  return paths;
}

const marks = makeMarks();

// oba typy displeje sdileji kovovy okraj a smer odlesku.
const GlassFinish = memo(function GlassFinish({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={`${id}-rim`} x2="0.35" y2="1">
        <stop stopColor="#383f49" />
        <stop offset=".13" stopColor="#fdfefe" />
        <stop offset=".34" stopColor="#a4acb5" />
        <stop offset=".58" stopColor="#ffffff" />
        <stop offset=".82" stopColor="#b7bdc8" />
        <stop offset="1" stopColor="#48505d" />
      </linearGradient>
      <radialGradient id={`${id}-face`} cy=".54" r=".49">
        <stop stopColor="#ffffff" />
        <stop offset=".72" stopColor="#f9fafc" />
        <stop offset=".83" stopColor="#e9ebef" />
        <stop offset=".91" stopColor="#bdc3cc" />
        <stop offset=".95" stopColor="#fafcff" />
        <stop offset="1" stopColor="#c1c6d0" />
      </radialGradient>
      <linearGradient
        id={`${id}-light`}
        gradientUnits="userSpaceOnUse"
        x1="0"
        y1="-55"
        x2="-93"
        y2="143"
        spreadMethod="repeat"
      >
        <stop stopColor="#fff" stopOpacity=".33" />
        <stop offset=".15" stopColor="#fff" stopOpacity=".28" />
        <stop offset=".34" stopColor="#404867" stopOpacity=".14" />
        <stop offset=".66" stopColor="#404867" stopOpacity=".14" />
        <stop offset=".85" stopColor="#fff" stopOpacity=".28" />
        <stop offset="1" stopColor="#fff" stopOpacity=".33" />
      </linearGradient>
      <linearGradient id={`${id}-screen`} x1="0" y1="0" x2="0.22" y2="1">
        <stop stopColor="#0d1117" />
        <stop offset=".48" stopColor="#232931" />
        <stop offset="1" stopColor="#11141a" />
      </linearGradient>
    </defs>
  );
});

const Dial = memo(function Dial({ id }: { id: string }) {
  return (
    <>
      <circle r="587" fill={`url(#${id}-rim)`} stroke="#545c67" strokeWidth="10" />
      <circle r="573" fill={`url(#${id}-face)`} stroke="#ffffff" strokeWidth="9" />
      <circle r="511" fill="none" stroke="#424b5a" strokeOpacity=".3" strokeWidth="4" />
      <g stroke="#292c31">
        <path d={marks[0]} strokeWidth="1.9" opacity=".62" />
        <path d={marks[1]} strokeWidth="3.8" opacity=".91" />
        <path d={marks[2]} strokeWidth="9" />
      </g>
      <circle r="585" fill={`url(#${id}-light)`} />
    </>
  );
});

// segmenty v poradi od horni hrany po smeru hodinovych rucicek, stred je posledni.
const segments = [
  "M6 4 10 0H44L48 4 43 9H11Z",
  "M50 6 54 10V43L50 48 45 43V11Z",
  "M50 52 54 57V90L50 94 45 89V57Z",
  "M6 96 11 91H43L48 96 44 100H10Z",
  "M4 52 9 57V89L4 94 0 90V57Z",
  "M4 6 9 11V43L4 48 0 43V10Z",
  "M6 50 11 46H43L48 50 43 54H11Z",
];
const digits = [
  "012345",
  "12",
  "01643",
  "01236",
  "5612",
  "05623",
  "056234",
  "012",
  "0123456",
  "012356",
].map((active) => Array.from(active, (index) => segments[Number(index)]).join(" "));

// pevne pozice cislic zabrani posunu pri prechodu mezi minutami.
const DigitalFace = memo(function DigitalFace({ id, time }: { id: string; time: string }) {
  return (
    <>
      <rect
        x="-594"
        y="-254"
        width="1188"
        height="508"
        rx="134"
        fill={`url(#${id}-rim)`}
        stroke="#545c67"
        strokeWidth="5"
      />
      <rect
        x="-580"
        y="-240"
        width="1160"
        height="480"
        rx="121"
        fill={`url(#${id}-face)`}
        stroke="white"
        strokeWidth="5"
      />
      <rect
        x="-552"
        y="-212"
        width="1104"
        height="424"
        rx="99"
        fill={`url(#${id}-screen)`}
        stroke="#545c67"
        strokeWidth="8"
      />
      <rect
        x="-549"
        y="-209"
        width="1098"
        height="418"
        rx="96"
        fill={`url(#${id}-light)`}
        opacity=".24"
      />
      <g transform="scale(3.1) translate(0 -50)" fill="#f8fafc">
        {[-142, -76, 22, 88].map((x, index) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <path d={digits[8]} opacity=".055" />
            <path d={digits[Number(time[index < 2 ? index : index + 1])]} />
          </g>
        ))}
        <g fill="var(--bod-brand-lime)">
          <circle cy="32" r="6" />
          <circle cy="68" r="6" />
        </g>
      </g>
    </>
  );
});

// pro mistni cas skoly ve formatu HH:mm. obe varianty sdileji stred a vysku,
// velikost rid pres --clock-size na rodici. pozadi patri do rozvrzeni.
export function GlassClock({
  time,
  second,
  mode = "analog",
}: {
  time: string;
  second: number;
  mode?: "analog" | "digital";
}) {
  const id = useId();
  const hour = Number(time.slice(0, 2));
  const minute = Number(time.slice(3, 5));
  return (
    <time className="ui-glass-clock" data-mode={mode} dateTime={time}>
      <span className="sr-only">{time}</span>
      <svg
        viewBox={mode === "digital" ? "-600 -260 1200 520" : "-600 -600 1200 1200"}
        aria-hidden="true"
      >
        <GlassFinish id={id} />
        {mode === "digital" ? (
          <DigitalFace id={id} time={time} />
        ) : (
          <>
            <Dial id={id} />
            <g stroke="var(--bod-light-text)" strokeLinecap="round">
              <path
                className="ui-glass-second"
                d="M0 0V-373"
                stroke="var(--bod-light-text-muted)"
                strokeWidth="10.5"
                transform={`rotate(${second * 6})`}
              />
              <path
                d="M0 0V-296"
                strokeWidth="17.2"
                transform={`rotate(${(hour % 12) * 30 + minute / 2})`}
              />
              <path d="M0 0V-401" strokeWidth="12.9" transform={`rotate(${minute * 6})`} />
            </g>
            <circle r="22" fill="var(--bod-light-text)" />
          </>
        )}
      </svg>
    </time>
  );
}
