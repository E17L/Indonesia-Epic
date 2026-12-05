import { NextResponse, type NextRequest } from "next/server";
import { toErrorResponse } from "@/server/http/api-response";
import { processCmsRevalidation } from "@/server/services/revalidation-service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const outcome = processCmsRevalidation({
      rawBody,
      signatureHeader: request.headers.get("x-wp-webhook-signature"),
      timestampHeader: request.headers.get("x-wp-webhook-timestamp"),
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
    return toErrorResponse(err, "POST /api/revalidate");
  }
}
