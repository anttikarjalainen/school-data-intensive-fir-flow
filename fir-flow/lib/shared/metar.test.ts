import { describe, expect, it } from "vitest";
import { compassDirection, decodeMetar, describeWind } from "./metar";

describe("decodeMetar", () => {
  it("decodes the example from the project report", () => {
    const m = decodeMetar("EFHK 021800Z 27015KT 9999 BKN025 03/M01 Q1012");
    expect(m.station).toBe("EFHK");
    expect(m.observation).toEqual({ day: 2, time: "18:00", raw: "021800Z" });
    expect(m.wind).toMatchObject({ directionDeg: 270, speedKt: 15, gustKt: null });
    expect(m.visibility).toMatchObject({ meters: 9999, cavok: false });
    expect(m.clouds?.layers).toEqual([{ cover: "BKN", heightFt: 2500, type: null }]);
    expect(m.temperature).toMatchObject({ temperatureC: 3, dewPointC: -1 });
    expect(m.qnh).toMatchObject({ hpa: 1012 });
    expect(m.plainLanguage).toBe(
      "Wind from the west at 15 knots and visibility over 10 km. Mostly cloudy at 2,500 feet, temperature +3 °C.",
    );
  });

  it("decodes weather phenomena, low cloud and negative temperatures", () => {
    const m = decodeMetar("METAR EFHK 160650Z 24006KT 7000 -FZDZ OVC002 M00/M00 Q1010 NOSIG");
    expect(m.weather).toEqual([{ raw: "-FZDZ", text: "light freezing drizzle" }]);
    expect(m.clouds?.layers[0]).toEqual({ cover: "OVC", heightFt: 200, type: null });
    expect(m.temperature?.temperatureC).toBe(-0);
    expect(m.plainLanguage).toContain("Light freezing drizzle.");
  });

  it("handles CAVOK, gusts, variable direction and stops at the trend group", () => {
    const m = decodeMetar("EFRO 161220Z 18012G25KT 150V220 CAVOK M12/M15 Q1031 BECMG 5000 SN");
    expect(m.wind).toMatchObject({ speedKt: 12, gustKt: 25, varyingBetween: [150, 220] });
    expect(m.visibility?.cavok).toBe(true);
    expect(m.weather).toEqual([]); // SN belongs to the trend, not the observation
    expect(m.plainLanguage).toBe(
      "Wind from the south at 12 knots gusting 25 and visibility over 10 km. No significant cloud, temperature −12 °C.",
    );
  });

  it("handles calm wind and vertical visibility", () => {
    const m = decodeMetar("EFOU 160650Z 00000KT 0300 FG VV002 M05/M05 Q1020");
    expect(describeWind(m.wind!)).toBe("Calm");
    expect(m.weather[0].text).toBe("fog");
    expect(m.clouds?.layers[0].cover).toBe("VV");
  });
});

describe("compassDirection", () => {
  it.each([[0, "north"], [44, "north-east"], [270, "west"], [338, "north"]])("%i° → %s", (deg, text) => {
    expect(compassDirection(deg)).toBe(text);
  });
});
