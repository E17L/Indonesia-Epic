import { NextResponse, type NextRequest } from "next/server";
import { toErrorResponse } from "@/server/http/api-response";
import { processDokuWebhookForCurrentRequest } from "@/server/services/doku-webhook-service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const outcome = await processDokuWebhookForCurrentRequest({
      rawBody,
      clientIdHeader: request.headers.get("client-id"),
      requestIdHeader: request.headers.get("request-id"),
      requestTimestampHeader: request.headers.get("request-timestamp"),
      signatureHeader: request.headers.get("signature"),
      digestHeader: request.headers.get("digest"),
    });

    if (!outcome.ok) {
      return NextResponse.json(
        { error: { code: outcome.code, message: outcome.message } },
        { status: outcome.status, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(outcome.body, {
      status: outcome.status,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "POST /api/webhooks/doku");
  }
}
