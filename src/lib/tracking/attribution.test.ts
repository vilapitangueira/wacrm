import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { extractProtocol, resolveClickAttribution, recordContactAttribution } from "./attribution";
import { encodeInvisible } from "./invisible-encoding";

describe("extractProtocol", () => {
  it("extracts the digits from the labeled reference format", () => {
    expect(
      extractProtocol("(Protocolo nº: 991100768) Não apague esta mensagem, envie para..."),
    ).toBe("991100768");
  });

  it("extracts the protocol even when the user edited/appended text", () => {
    expect(
      extractProtocol(
        "Olá, gostaria de saber mais (Protocolo nº: 123456789) e também sobre o plano anual",
      ),
    ).toBe("123456789");
  });

  it("falls back to a bare 9-digit run when there is no 'protocolo' label", () => {
    expect(extractProtocol("ref 123456789 please")).toBe("123456789");
  });

  it("returns null for unrelated text", () => {
    expect(extractProtocol("Olá, tudo bem?")).toBeNull();
    expect(extractProtocol(null)).toBeNull();
    expect(extractProtocol(undefined)).toBeNull();
  });
});

// ------------------------------------------------------------
// Minimal chainable Supabase stub, scripted per table — mirrors the
// pattern in src/lib/whatsapp/resolve-conversation.test.ts.
// ------------------------------------------------------------
function makeDb(script: {
  click?: { id: string; tracking_link_id: string; account_id: string; visitor_id: string | null; session_id: string | null } | null;
  visitor?: { first_touch: unknown; last_touch: unknown } | null;
  existingAttribution?: { id: string } | null;
  insertError?: { code?: string } | null;
}): SupabaseClient {
  let table = "";
  const builder: Record<string, unknown> = {
    select: () => builder,
    insert: () => builder,
    eq: () => builder,
    maybeSingle: () => {
      if (table === "whatsapp_clicks") return Promise.resolve({ data: script.click ?? null, error: null });
      if (table === "visitors") return Promise.resolve({ data: script.visitor ?? null, error: null });
      if (table === "contact_attribution")
        return Promise.resolve({ data: script.existingAttribution ?? null, error: null });
      return Promise.resolve({ data: null, error: null });
    },
    then: (resolve: (v: { data: null; error: unknown }) => void) =>
      resolve({ data: null, error: script.insertError ?? null }),
  };
  return {
    from: (t: string) => {
      table = t;
      return builder;
    },
  } as unknown as SupabaseClient;
}

describe("resolveClickAttribution", () => {
  it("returns null when the message carries no protocol at all", async () => {
    const db = makeDb({});
    const result = await resolveClickAttribution(db, "acct-1", "Olá, tudo bem?");
    expect(result).toBeNull();
  });

  it("resolves the full chain for a visible protocol match", async () => {
    const db = makeDb({
      click: {
        id: "click-1",
        tracking_link_id: "link-1",
        account_id: "acct-1",
        visitor_id: "visitor-1",
        session_id: "session-1",
      },
      visitor: { first_touch: { utm_source: "google" }, last_touch: { utm_source: "instagram" } },
    });
    const result = await resolveClickAttribution(
      db,
      "acct-1",
      "(Protocolo nº: 991100768) mensagem",
    );
    expect(result).toEqual({
      whatsappClickId: "click-1",
      trackingLinkId: "link-1",
      accountId: "acct-1",
      visitorId: "visitor-1",
      sessionId: "session-1",
      firstTouch: { utm_source: "google" },
      lastTouch: { utm_source: "instagram" },
    });
  });

  it("falls back to the invisible-encoded payload when no visible protocol matches", async () => {
    const db = makeDb({
      click: {
        id: "click-2",
        tracking_link_id: "link-2",
        account_id: "acct-1",
        visitor_id: null,
        session_id: null,
      },
      visitor: null,
    });
    const message = encodeInvisible("mensagem sem protocolo visivel", "555555555");
    const result = await resolveClickAttribution(db, "acct-1", message);
    expect(result?.whatsappClickId).toBe("click-2");
  });
});

describe("recordContactAttribution", () => {
  it("is a no-op when a record already exists for this contact", async () => {
    const db = makeDb({ existingAttribution: { id: "existing" } });
    await expect(
      recordContactAttribution(db, { accountId: "acct-1", contactId: "contact-1" }),
    ).resolves.toBeUndefined();
  });

  it("treats a unique-violation on insert as success (concurrent write already recorded it)", async () => {
    const db = makeDb({ existingAttribution: null, insertError: { code: "23505" } });
    await expect(
      recordContactAttribution(db, { accountId: "acct-1", contactId: "contact-1" }),
    ).resolves.toBeUndefined();
  });

  it("rethrows a non-unique-violation insert error", async () => {
    const db = makeDb({ existingAttribution: null, insertError: { code: "99999" } });
    await expect(
      recordContactAttribution(db, { accountId: "acct-1", contactId: "contact-1" }),
    ).rejects.toBeTruthy();
  });
});
