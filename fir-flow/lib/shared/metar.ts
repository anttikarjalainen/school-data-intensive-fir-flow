/**
 * METAR decoder: turns a raw aviation weather report (ICAO Annex 3 format) into
 * structured values and a plain-language explanation (FR5).
 *
 * Example: "EFHK 021800Z 27015KT 9999 BKN025 03/M01 Q1012"
 *   → "Wind from the west at 15 knots and visibility over 10 km.
 *      Mostly cloudy at 2,500 feet, temperature +3 °C."
 *
 * Only the main body of the report is decoded. Trend forecasts (NOSIG, BECMG,
 * TEMPO) and remarks are kept in the raw text but not explained.
 */

export type CloudCover = "FEW" | "SCT" | "BKN" | "OVC" | "VV";

export type DecodedMetar = {
  station: string;
  raw: string;
  observation: { day: number; time: string; raw: string } | null;
  wind: {
    raw: string;
    directionDeg: number | null; // null = variable
    speedKt: number;
    gustKt: number | null;
    varyingBetween: [number, number] | null;
  } | null;
  visibility: { raw: string; meters: number | null; cavok: boolean } | null;
  weather: { raw: string; text: string }[];
  clouds: { raw: string; layers: { cover: CloudCover; heightFt: number | null; type: string | null }[]; text: string } | null;
  temperature: { raw: string; temperatureC: number; dewPointC: number | null } | null;
  qnh: { raw: string; hpa: number } | null;
  plainLanguage: string;
};

const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

/** 270 → "west", 225 → "south-west". */
export function compassDirection(degrees: number): string {
  return COMPASS[Math.round((degrees % 360) / 45) % 8];
}

const COVER_TEXT: Record<CloudCover, string> = {
  FEW: "Few clouds",
  SCT: "Scattered clouds",
  BKN: "Mostly cloudy",
  OVC: "Overcast",
  VV: "Sky obscured, vertical visibility",
};
const COVER_NOUN: Record<CloudCover, string> = {
  FEW: "Few clouds",
  SCT: "Scattered cloud",
  BKN: "Broken cloud",
  OVC: "Overcast",
  VV: "Vertical visibility",
};

const WEATHER_PARTS: Record<string, string> = {
  VC: "in the vicinity", MI: "shallow", BC: "patches of", PR: "partial", DR: "drifting",
  BL: "blowing", SH: "showers of", TS: "thunderstorm with", FZ: "freezing",
  DZ: "drizzle", RA: "rain", SN: "snow", SG: "snow grains", IC: "ice crystals", PL: "ice pellets",
  GR: "hail", GS: "small hail", UP: "unknown precipitation", BR: "mist", FG: "fog", FU: "smoke",
  VA: "volcanic ash", DU: "dust", SA: "sand", HZ: "haze", PO: "dust whirls", SQ: "squalls",
  FC: "funnel cloud", SS: "sandstorm", DS: "duststorm",
};
const WEATHER_TOKEN = /^(-|\+|VC)?(MI|BC|PR|DR|BL|SH|TS|FZ)?((DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PO|SQ|FC|SS|DS)+)$/;

function describeWeather(token: string): string | null {
  const m = WEATHER_TOKEN.exec(token);
  if (!m) return null;
  const [, intensity, descriptor, phenomena] = m;
  const words: string[] = [];
  if (intensity === "-") words.push("light");
  if (intensity === "+") words.push("heavy");
  if (descriptor) words.push(WEATHER_PARTS[descriptor]);
  const kinds = phenomena.match(/.{2}/g)!.map((p) => WEATHER_PARTS[p]);
  words.push(kinds.join(" and "));
  if (intensity === "VC") words.push(WEATHER_PARTS.VC);
  return words.join(" ");
}

const formatThousands = (n: number) => n.toLocaleString("en-US");
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0");
const parseTemp = (t: string) => (t.startsWith("M") ? -Number(t.slice(1)) : Number(t));

export function decodeMetar(rawInput: string): DecodedMetar {
  const raw = rawInput.trim().replace(/^(METAR|SPECI)\s+/, "").replace(/=$/, "");
  const tokens = raw.split(/\s+/);
  const result: DecodedMetar = {
    station: tokens[0] ?? "",
    raw,
    observation: null,
    wind: null,
    visibility: null,
    weather: [],
    clouds: null,
    temperature: null,
    qnh: null,
    plainLanguage: "",
  };

  const cloudTokens: string[] = [];
  for (const token of tokens.slice(1)) {
    if (/^(NOSIG|BECMG|TEMPO|RMK)$/.test(token)) break; // trend / remarks follow

    let m: RegExpExecArray | null;
    if ((m = /^(\d{2})(\d{2})(\d{2})Z$/.exec(token))) {
      result.observation = { day: Number(m[1]), time: `${m[2]}:${m[3]}`, raw: token };
    } else if ((m = /^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/.exec(token))) {
      const toKt = m[4] === "MPS" ? 1.943844 : 1;
      result.wind = {
        raw: token,
        directionDeg: m[1] === "VRB" ? null : Number(m[1]),
        speedKt: Math.round(Number(m[2]) * toKt),
        gustKt: m[3] ? Math.round(Number(m[3]) * toKt) : null,
        varyingBetween: null,
      };
    } else if ((m = /^(\d{3})V(\d{3})$/.exec(token)) && result.wind) {
      result.wind.varyingBetween = [Number(m[1]), Number(m[2])];
      result.wind.raw += ` ${token}`;
    } else if (token === "CAVOK") {
      result.visibility = { raw: token, meters: 10000, cavok: true };
    } else if (/^\d{4}$/.test(token) && !result.visibility) {
      result.visibility = { raw: token, meters: Number(token), cavok: false };
    } else if (/^(FEW|SCT|BKN|OVC)(\d{3}|\/\/\/)(CB|TCU)?$/.test(token) || /^VV(\d{3}|\/\/\/)$/.test(token) || /^(NSC|NCD|SKC|CLR)$/.test(token)) {
      cloudTokens.push(token);
    } else if ((m = /^(M?\d{2})\/(M?\d{2})?$/.exec(token))) {
      result.temperature = { raw: token, temperatureC: parseTemp(m[1]), dewPointC: m[2] ? parseTemp(m[2]) : null };
    } else if ((m = /^Q(\d{4})$/.exec(token))) {
      result.qnh = { raw: token, hpa: Number(m[1]) };
    } else if ((m = /^A(\d{4})$/.exec(token))) {
      result.qnh = { raw: token, hpa: Math.round(Number(m[1]) * 0.338639) }; // inHg → hPa
    } else {
      const text = describeWeather(token);
      if (text) result.weather.push({ raw: token, text });
    }
  }

  if (cloudTokens.length > 0) result.clouds = decodeClouds(cloudTokens);
  result.plainLanguage = explain(result);
  return result;
}

function decodeClouds(tokens: string[]): NonNullable<DecodedMetar["clouds"]> {
  const layers: NonNullable<DecodedMetar["clouds"]>["layers"] = [];
  for (const token of tokens) {
    const m = /^(FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/)(CB|TCU)?$/.exec(token);
    if (m) layers.push({ cover: m[1] as CloudCover, heightFt: m[2] === "///" ? null : Number(m[2]) * 100, type: m[3] ?? null });
  }
  const text = layers.length
    ? layers
        .map((l) => {
          const height = l.heightFt === null ? "" : ` at ${formatThousands(l.heightFt)} ft (about ${formatThousands(Math.round((l.heightFt * 0.3048) / 10) * 10)} m)`;
          const type = l.type === "CB" ? ", cumulonimbus" : l.type === "TCU" ? ", towering cumulus" : "";
          return `${COVER_NOUN[l.cover]}${height}${type}`;
        })
        .join("; ")
    : "No significant cloud";
  return { raw: tokens.join(" "), layers, text };
}

/** Wind sentence fragment used in both the summary and the wind tile. */
export function describeWind(wind: NonNullable<DecodedMetar["wind"]>): string {
  if (wind.speedKt === 0) return "Calm";
  const from = wind.directionDeg === null ? "Variable" : `From the ${compassDirection(wind.directionDeg)}`;
  const gust = wind.gustKt ? `, gusting ${wind.gustKt}` : "";
  return `${from}, ${wind.speedKt} knots${gust} (about ${Math.round(wind.speedKt * 0.5144)} m/s)`;
}

export function describeVisibility(visibility: NonNullable<DecodedMetar["visibility"]>): string {
  if (visibility.cavok) return "10 km or more, no significant cloud";
  const meters = visibility.meters ?? 0;
  if (meters >= 9999) return "10 km or more";
  if (meters >= 5000) return `${Math.round(meters / 1000)} km`;
  return `${formatThousands(meters)} m`;
}

function explain(m: DecodedMetar): string {
  const sentences: string[] = [];
  const first: string[] = [];

  if (m.wind) {
    if (m.wind.speedKt === 0) first.push("Wind calm");
    else if (m.wind.directionDeg === null) first.push(`Wind variable at ${m.wind.speedKt} knots`);
    else first.push(`Wind from the ${compassDirection(m.wind.directionDeg)} at ${m.wind.speedKt} knots${m.wind.gustKt ? ` gusting ${m.wind.gustKt}` : ""}`);
  }
  if (m.visibility) {
    const meters = m.visibility.meters ?? 0;
    first.push(meters >= 9999 ? "visibility over 10 km" : `visibility ${describeVisibility(m.visibility)}`);
  }
  if (first.length) sentences.push(first.join(" and "));
  if (m.weather.length) sentences.push(capitalise(m.weather.map((w) => w.text).join(", ")));

  const second: string[] = [];
  if (m.visibility?.cavok) second.push("No significant cloud");
  else if (m.clouds) {
    const lowest = m.clouds.layers[0];
    if (!lowest) second.push("No significant cloud");
    else second.push(`${COVER_TEXT[lowest.cover]}${lowest.heightFt !== null ? ` at ${formatThousands(lowest.heightFt)} feet` : ""}`);
  }
  if (m.temperature) second.push(`temperature ${signed(m.temperature.temperatureC)} °C`);
  if (second.length) sentences.push(capitalise(second.join(", ")));

  return sentences.map((s) => `${s}.`).join(" ");
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Formats a temperature value the way the UI shows it, e.g. −1 → "−1 °C". */
export const formatCelsius = (c: number) => `${signed(c)} °C`;
