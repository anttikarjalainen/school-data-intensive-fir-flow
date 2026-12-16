"use client";
/**
 * Weather Information – raw METAR and its plain-language explanation for a
 * selected airport (project work part 1, ch. 2.2.4, FR5). Data comes from the
 * MongoDB Weather DB through GET /api/weather.
 */
import { useEffect, useState } from "react";
import { describeVisibility, describeWind, formatCelsius } from "@/lib/shared/metar";
import { finnishLocalTime, utcDateTime } from "@/lib/shared/format";
import type { WeatherReport, WeatherStation } from "@/lib/shared/types";

function Tile({ title, token, meaning, children }: { title: string; token: string; meaning: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3.5 rounded-lg border border-line bg-panel px-[18px] py-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="text-[13px] text-muted">{title}</span>
        <span className="font-mono text-[15px] text-accent">{token}</span>
        <span className="text-[15px] leading-snug text-ink-strong">{meaning}</span>
      </div>
      {children}
    </div>
  );
}

/** Arrow showing where the wind blows TO (a westerly wind points east). */
function WindArrow({ fromDeg }: { fromDeg: number }) {
  return (
    <svg role="img" aria-label="Wind direction" width="48" height="48" viewBox="0 0 48 48" className="flex-none">
      <circle cx="24" cy="24" r="21" fill="none" stroke="#2A3B47" strokeWidth="1.5" />
      <text x="24" y="10" textAnchor="middle" fontSize="8" fill="#8A9BA8">N</text>
      <g transform={`rotate(${(fromDeg + 180) % 360} 24 24)`}>
        <line x1="24" y1="36" x2="24" y2="14" stroke="#E6EEF3" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M24 10 L29 18 L19 18 Z" fill="#E6EEF3" />
      </g>
    </svg>
  );
}

function ReportTiles({ report }: { report: WeatherReport }) {
  const m = report.decoded;
  return (
    <section aria-label="Report elements" className="grid grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] gap-3">
      {m.wind && (
        <Tile title="Wind" token={m.wind.raw} meaning={describeWind(m.wind)}>
          {m.wind.directionDeg !== null && m.wind.speedKt > 0 && <WindArrow fromDeg={m.wind.directionDeg} />}
        </Tile>
      )}
      {m.visibility && <Tile title="Visibility" token={m.visibility.raw} meaning={describeVisibility(m.visibility)} />}
      {m.weather.length > 0 && (
        <Tile title="Present weather" token={m.weather.map((w) => w.raw).join(" ")} meaning={m.weather.map((w) => w.text).join(", ")} />
      )}
      {m.clouds && <Tile title="Clouds" token={m.clouds.raw} meaning={m.clouds.text} />}
      {m.temperature && (
        <Tile
          title="Temperature / dew point"
          token={m.temperature.raw}
          meaning={`${formatCelsius(m.temperature.temperatureC)}${m.temperature.dewPointC !== null ? ` / ${formatCelsius(m.temperature.dewPointC)}` : ""}`}
        />
      )}
      {m.qnh && <Tile title="Pressure (QNH)" token={m.qnh.raw} meaning={`${m.qnh.hpa} hPa`} />}
      {m.observation && (
        <Tile
          title="Observation time"
          token={m.observation.raw}
          meaning={`Day ${m.observation.day} of the month, ${m.observation.time} UTC`}
        />
      )}
    </section>
  );
}

export function WeatherView() {
  const [stations, setStations] = useState<WeatherStation[] | null>(null);
  const [station, setStation] = useState("EFHK");
  const [report, setReport] = useState<WeatherReport | null>(null);

  useEffect(() => {
    fetch("/api/weather", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then(setStations)
      .catch(() => setStations([]));
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/weather/${station}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => !cancelled && setReport(data))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [station]);

  const shown = report?.station === station ? report : null;

  return (
    <main className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col gap-5 px-6 py-7">
      <div className="flex flex-col gap-1">
        <h1 className="text-[26px] font-semibold">Weather Information</h1>
        <p className="text-sm text-muted">Aviation weather report (METAR) with a plain-language explanation</p>
      </div>

      <div role="group" aria-label="Airport" className="flex flex-wrap gap-2">
        {(stations ?? []).map((s) => (
          <button
            key={s.station}
            type="button"
            aria-pressed={s.station === station}
            onClick={() => setStation(s.station)}
            className={`flex min-h-11 items-center gap-2.5 rounded-md border px-3.5 text-sm text-ink-strong ${
              s.station === station ? "border-accent bg-selected" : "border-line"
            }`}
          >
            <span className="font-mono font-semibold">{s.station}</span>
            <span className="text-dim">{s.name}</span>
          </button>
        ))}
      </div>

      {!shown ? (
        <p className="text-muted">Loading weather report…</p>
      ) : (
        <>
          <section aria-label="METAR" className="flex flex-col gap-[18px] rounded-lg border border-line bg-panel px-6 py-[22px]">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
              <h2 className="text-xl font-semibold">
                {shown.name} <span className="font-mono font-medium text-muted">{shown.station}</span>
              </h2>
              <span className="text-sm text-dim">
                Observed {utcDateTime(shown.observedAt)} UTC ({finnishLocalTime(shown.observedAt)} local)
              </span>
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-xs tracking-[0.1em] text-muted">METAR</span>
              <p className="overflow-x-auto whitespace-nowrap rounded-md border border-line bg-bg px-[18px] py-4 font-mono text-2xl font-medium tracking-[0.02em] text-ink-strong">
                {shown.decoded.raw}
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-xs tracking-[0.1em] text-muted">IN PLAIN LANGUAGE</span>
              <p className="max-w-[820px] text-lg leading-relaxed text-ink-strong">{shown.decoded.plainLanguage}</p>
            </div>
          </section>
          <ReportTiles report={shown} />
          <p className="text-xs text-muted">Source: {shown.source} (saved in the data snapshot).</p>
        </>
      )}
    </main>
  );
}
