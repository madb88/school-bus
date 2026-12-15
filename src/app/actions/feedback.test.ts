import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkFeedbackRateLimit } from "@/lib/feedback/rate-limit";
import { sendFeedbackEmail } from "@/lib/feedback/send-email";
import { verifyTurnstileToken } from "@/lib/feedback/turnstile";
import { sendFeedback } from "./feedback";

vi.mock("next/headers", () => ({
  headers: vi.fn(async () =>
    new Headers({ "x-forwarded-for": "203.0.113.77" }),
  ),
}));

vi.mock("@/lib/feedback/turnstile", () => ({
  verifyTurnstileToken: vi.fn(),
}));

vi.mock("@/lib/feedback/rate-limit", () => ({
  checkFeedbackRateLimit: vi.fn(),
}));

vi.mock("@/lib/feedback/send-email", () => ({
  sendFeedbackEmail: vi.fn(),
}));

const idle = { ok: false, message: "" };

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

describe("sendFeedback", () => {
  beforeEach(() => {
    vi.mocked(verifyTurnstileToken).mockReset();
    vi.mocked(checkFeedbackRateLimit).mockReset();
    vi.mocked(sendFeedbackEmail).mockReset();
    vi.mocked(verifyTurnstileToken).mockResolvedValue(true);
    vi.mocked(checkFeedbackRateLimit).mockResolvedValue({ ok: true });
    vi.mocked(sendFeedbackEmail).mockResolvedValue({ ok: true });
  });

  it("sends a valid opinion", async () => {
    const result = await sendFeedback(
      idle,
      form({
        message: "Fajna aplikacja",
        email: "parent@example.com",
        "cf-turnstile-response": "token-ok",
      }),
    );

    expect(result).toEqual({ ok: true, message: "Dziękujemy za opinię." });
    expect(verifyTurnstileToken).toHaveBeenCalledWith("token-ok", "203.0.113.77");
    expect(checkFeedbackRateLimit).toHaveBeenCalledWith("203.0.113.77");
    expect(sendFeedbackEmail).toHaveBeenCalledWith({
      message: "Fajna aplikacja",
      replyTo: "parent@example.com",
    });
  });

  it("silently accepts honeypot bots without sending mail", async () => {
    const result = await sendFeedback(
      idle,
      form({
        website: "http://spam.example",
        message: "spam",
        "cf-turnstile-response": "x",
      }),
    );

    expect(result).toEqual({ ok: true, message: "Dziękujemy za opinię." });
    expect(verifyTurnstileToken).not.toHaveBeenCalled();
    expect(sendFeedbackEmail).not.toHaveBeenCalled();
  });

  it("rejects an empty message", async () => {
    const result = await sendFeedback(
      idle,
      form({ message: "   ", "cf-turnstile-response": "token" }),
    );
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/treść opinii/i);
    expect(sendFeedbackEmail).not.toHaveBeenCalled();
  });

  it("rejects an invalid reply-to email", async () => {
    const result = await sendFeedback(
      idle,
      form({
        message: "Treść",
        email: "not-an-email",
        "cf-turnstile-response": "token",
      }),
    );
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/e-mail/i);
    expect(verifyTurnstileToken).not.toHaveBeenCalled();
  });

  it("rejects when Turnstile fails", async () => {
    vi.mocked(verifyTurnstileToken).mockResolvedValue(false);
    const result = await sendFeedback(
      idle,
      form({ message: "Treść", "cf-turnstile-response": "bad" }),
    );
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/zweryfikować formularza/i);
    expect(sendFeedbackEmail).not.toHaveBeenCalled();
  });

  it("rejects when the rate limit is hit", async () => {
    vi.mocked(checkFeedbackRateLimit).mockResolvedValue({
      ok: false,
      retryAfterSec: 60,
    });
    const result = await sendFeedback(
      idle,
      form({ message: "Treść", "cf-turnstile-response": "token" }),
    );
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/zbyt wiele opinii/i);
    expect(sendFeedbackEmail).not.toHaveBeenCalled();
  });

  it("surfaces send-email failures", async () => {
    vi.mocked(sendFeedbackEmail).mockResolvedValue({
      ok: false,
      error: "Nie udało się wysłać wiadomości.",
    });
    const result = await sendFeedback(
      idle,
      form({ message: "Treść", "cf-turnstile-response": "token" }),
    );
    expect(result).toEqual({
      ok: false,
      message: "Nie udało się wysłać wiadomości.",
    });
  });
});
