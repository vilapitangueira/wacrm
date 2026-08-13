import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ENV_VARS = [
  "GOOGLE_ADS_CLIENT_ID",
  "GOOGLE_ADS_CLIENT_SECRET",
  "GOOGLE_ADS_REFRESH_TOKEN",
  "GOOGLE_ADS_CUSTOMER_ID",
  "GOOGLE_ADS_DEVELOPER_TOKEN",
] as const;

const queryMock = vi.fn();

vi.mock("google-ads-api", () => ({
  GoogleAdsApi: vi.fn().mockImplementation(function GoogleAdsApiMock() {
    return {
      Customer: vi.fn().mockImplementation(function CustomerMock() {
        return { query: queryMock };
      }),
    };
  }),
}));

let originalEnv: Record<string, string | undefined>;

beforeEach(() => {
  originalEnv = {};
  for (const key of ENV_VARS) originalEnv[key] = process.env[key];
  queryMock.mockReset();
});

afterEach(() => {
  for (const key of ENV_VARS) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
});

function setAllEnvVars() {
  for (const key of ENV_VARS) process.env[key] = `test-${key}`;
}

describe("isGoogleAdsClickSyncConfigured / fetchClickTerms — credential guard", () => {
  it("reports not configured and never calls the API when credentials are missing", async () => {
    for (const key of ENV_VARS) delete process.env[key];
    const { isGoogleAdsClickSyncConfigured, fetchClickTerms } = await import("./google-ads-click-sync");

    expect(isGoogleAdsClickSyncConfigured()).toBe(false);

    const result = await fetchClickTerms(["gclid-1"], "2026-08-01");
    expect(result.configured).toBe(false);
    expect(result.missingVars).toEqual(expect.arrayContaining(ENV_VARS as unknown as string[]));
    expect(result.matches.size).toBe(0);
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("reports configured once every required var is set", async () => {
    setAllEnvVars();
    const { isGoogleAdsClickSyncConfigured } = await import("./google-ads-click-sync");
    expect(isGoogleAdsClickSyncConfigured()).toBe(true);
  });

  it("returns an empty match set without calling the API when no gclids are given", async () => {
    setAllEnvVars();
    const { fetchClickTerms } = await import("./google-ads-click-sync");
    const result = await fetchClickTerms([], "2026-08-01");
    expect(result.configured).toBe(true);
    expect(result.matches.size).toBe(0);
    expect(queryMock).not.toHaveBeenCalled();
  });
});

describe("fetchClickTerms — GAQL result mapping", () => {
  it("maps click_view rows to gclid -> keyword/campaign/ad_group, keyed by gclid", async () => {
    setAllEnvVars();
    queryMock.mockResolvedValue([
      {
        click_view: { gclid: "gclid-1", keyword_info: { text: "comprar tenis" } },
        campaign: { id: 111 },
        ad_group: { id: 222 },
      },
      {
        click_view: { gclid: "gclid-2", keyword_info: null },
        campaign: { id: 333 },
        ad_group: null,
      },
    ]);

    const { fetchClickTerms } = await import("./google-ads-click-sync");
    const result = await fetchClickTerms(["gclid-1", "gclid-2", "gclid-3"], "2026-08-01");

    expect(result.configured).toBe(true);
    expect(result.matches.get("gclid-1")).toEqual({
      gclid: "gclid-1",
      keyword: "comprar tenis",
      campaignId: "111",
      adGroupId: "222",
    });
    expect(result.matches.get("gclid-2")).toEqual({
      gclid: "gclid-2",
      keyword: null,
      campaignId: "333",
      adGroupId: null,
    });
    // gclid-3 was requested but Google returned no click_view row for
    // it (e.g. non-search click) — absent from the map, not a null entry.
    expect(result.matches.has("gclid-3")).toBe(false);
  });

  it("includes the requested single-day filter and every gclid in the GAQL query", async () => {
    setAllEnvVars();
    queryMock.mockResolvedValue([]);
    const { fetchClickTerms } = await import("./google-ads-click-sync");

    await fetchClickTerms(["gclid-a", "gclid-b"], "2026-08-05");

    expect(queryMock).toHaveBeenCalledTimes(1);
    const gaql = queryMock.mock.calls[0][0] as string;
    expect(gaql).toContain("FROM click_view");
    expect(gaql).toContain('segments.date = "2026-08-05"');
    expect(gaql).toContain('"gclid-a"');
    expect(gaql).toContain('"gclid-b"');
  });

  it("propagates a query failure to the caller rather than swallowing it", async () => {
    setAllEnvVars();
    queryMock.mockRejectedValue(new Error("Google Ads API error: 429"));
    const { fetchClickTerms } = await import("./google-ads-click-sync");

    await expect(fetchClickTerms(["gclid-1"], "2026-08-01")).rejects.toThrow(
      "Google Ads API error: 429",
    );
  });
});
