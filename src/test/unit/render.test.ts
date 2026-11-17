import { it, expect } from "vitest";
import { renderEmail, personalize } from "@/lib/email/render";
import { campaignInput } from "@/lib/campaigns/validation";
it("uses a fallback and treats replacement dollar signs literally", () => {
  expect(personalize("Hi {{first_name}}", "")).toBe("Hi there");
  expect(personalize("Hi {{first_name}}", "$&")).toBe("Hi $&");
});
it("escapes raw HTML, substituted names, postal address and href attributes", () => {
  const r = renderEmail(
    {
      subject: "Hi {{first_name}}",
      body: '<script>alert(1)</script> **{{first_name}}** [safe](https://example.test/?x="y")',
    },
    "<img src=x onerror=alert(1)>",
    "<postal>",
    "https://example.test/unsubscribe/token",
  );
  expect(r.html).not.toContain("<script>");
  expect(r.html).not.toContain("<img");
  expect(r.html).toContain("&lt;img");
  expect(r.html).toContain("<strong>");
  expect(r.html).toContain("&quot;y&quot;");
  expect(r.text).toContain("Unsubscribe:");
});
it("does not let substituted names create formatting or unsafe links", () => {
  const r = renderEmail(
    { subject: "Hi", body: "{{first_name}} [bad](javascript:alert(1))" },
    "**injected**",
    "address",
  );
  expect(r.html).not.toContain("<strong>");
  expect(r.html).not.toContain('href="javascript:');
});
it("rejects header injection and unknown placeholders", () => {
  for (const subject of ["hi\r\nBcc: bad@example.test", "hi {{last_name}}"]) {
    expect(
      campaignInput.safeParse({ name: "n", subject, body: "test" }).success,
    ).toBe(false);
  }
});
