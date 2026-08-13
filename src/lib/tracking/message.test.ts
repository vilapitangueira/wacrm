import { describe, expect, it } from "vitest";
import { buildWhatsAppMessage, buildWhatsAppUrl, DEFAULT_MESSAGE_TEMPLATE } from "./message";

describe("buildWhatsAppMessage", () => {
  it("substitutes {protocol} into a custom template", () => {
    const msg = buildWhatsAppMessage(
      { message_template: "Ref {protocol} - hello" },
      "123456789",
    );
    expect(msg).toBe("Ref 123456789 - hello");
  });

  it("falls back to the default template when none is set", () => {
    const msg = buildWhatsAppMessage({ message_template: null }, "123456789");
    expect(msg).toBe(DEFAULT_MESSAGE_TEMPLATE.replaceAll("{protocol}", "123456789"));
  });

  it("falls back to the default template when the template is blank", () => {
    const msg = buildWhatsAppMessage({ message_template: "   " }, "123456789");
    expect(msg).toContain("123456789");
    expect(msg).toContain("Protocolo");
  });
});

describe("buildWhatsAppUrl", () => {
  it("builds an api.whatsapp.com deep link with digits-only phone and encoded text", () => {
    const url = buildWhatsAppUrl("+55 11 99999-8888", "Olá! Protocolo: 123");
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe("https://api.whatsapp.com/send");
    expect(parsed.searchParams.get("phone")).toBe("5511999998888");
    expect(parsed.searchParams.get("text")).toBe("Olá! Protocolo: 123");
  });
});
