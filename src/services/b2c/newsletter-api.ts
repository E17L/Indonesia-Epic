import type { AppLocale } from "@/i18n/routing";
import type { ApiErrorEnvelope } from "@/server/http/api-response";
import type { NewsletterSubscribeResult } from "@/server/services/newsletter-service";

async function readApiError(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as Partial<ApiErrorEnvelope>;
    if (data.error?.issues?.length) {
      return `${data.error.message}: ${data.error.issues.map((i) => `${i.path || "field"} (${i.message})`).join(", ")}`;
    }
    return data.error?.message ?? fallback;
  } catch {
    return fallback;
  }
}

export async function subscribeNewsletterApi(payload: {
  email: string;
  locale: AppLocale;
  source: string;
  companyWebsite?: string;
}): Promise<NewsletterSubscribeResult> {
  const response = await fetch("/api/newsletter", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await readApiError(response, "Unable to subscribe right now"));
  }
  return (await response.json()) as NewsletterSubscribeResult;
}
