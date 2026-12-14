import { NextResponse, type NextRequest } from "next/server";
import { toErrorResponse } from "@/server/http/api-response";
import { processResendDeliveryWebhookForCurrentRequest } from "@/server/services/email-outbox-service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const outcome = await processResendDeliveryWebhookForCurrentRequest({
      rawBody,
      svixId: request.headers.get("svix-id"),
      svixTimestamp: request.headers.get("svix-timestamp"),
      svixSignature: request.headers.get("svix-signature"),
    });

    if (!outcome.ok) {
      return NextResponse.json(
        { error: { code: outcome.code, message: outcome.message } },
        { status: outcome.status, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(
      { received: true, updated: outcome.updated },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "POST /api/webhooks/resend");
  }
}
