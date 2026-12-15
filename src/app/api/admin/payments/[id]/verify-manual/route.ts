import { NextResponse, type NextRequest } from "next/server";
import { DomainError } from "@/server/domain/errors";
import { toErrorResponse } from "@/server/http/api-response";
import { verifyAdminManualBankTransferForCurrentRequest } from "@/server/services/admin-payment-service";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const rawText = await request.text();
    let body: unknown = {};
    if (rawText.trim().length > 0) {
      try {
        body = JSON.parse(rawText);
      } catch {
        throw new DomainError("VALIDATION_FAILED", "Request body must be valid JSON");
      }
    }
    const result = await verifyAdminManualBankTransferForCurrentRequest(id, body);
    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    return toErrorResponse(err, "POST /api/admin/payments/[id]/verify-manual");
  }
}
