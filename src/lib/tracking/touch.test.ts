import { describe, expect, it } from "vitest";
import { mergeTouch, type TouchData } from "./touch";

const touch = (overrides: Partial<TouchData> = {}): TouchData => ({
  utm_source: null,
  utm_medium: null,
  utm_campaign: null,
  utm_term: null,
  utm_content: null,
  gclid: null,
  fbclid: null,
  gbraid: null,
  wbraid: null,
  landing_page: null,
  referrer: null,
  captured_at: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

describe("mergeTouch", () => {
  it("sets first_touch from the incoming touch when there is no existing first touch", () => {
    const incoming = touch({ utm_source: "google" });
    const { firstTouch, lastTouch } = mergeTouch(null, incoming);
    expect(firstTouch).toEqual(incoming);
    expect(lastTouch).toEqual(incoming);
  });

  it("preserves the existing first_touch across later sessions", () => {
    const original = touch({ utm_source: "google", utm_campaign: "launch" });
    const second = touch({ utm_source: "instagram", captured_at: "2026-02-01T00:00:00.000Z" });
    const { firstTouch, lastTouch } = mergeTouch(original, second);
    expect(firstTouch).toEqual(original);
    expect(lastTouch).toEqual(second);
  });

  it("always overwrites last_touch with the most recent touch", () => {
    const original = touch({ utm_source: "google" });
    const second = touch({ utm_source: "instagram" });
    const third = touch({ utm_source: "direct" });

    const afterSecond = mergeTouch(original, second);
    const afterThird = mergeTouch(afterSecond.firstTouch, third);

    expect(afterThird.firstTouch).toEqual(original);
    expect(afterThird.lastTouch).toEqual(third);
  });
});
