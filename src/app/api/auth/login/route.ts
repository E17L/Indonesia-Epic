import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, toErrorResponse } from "@/server/http/api-response";
import { signInWithEmailPassword } from "@/server/services/auth-service";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request);
    const user = await signInWithEmailPassword(body);
    return NextResponse.json(
      {
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          role: user.role,
          partnerAgencyId: user.partnerAgencyId,
        },
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "POST /api/auth/login");
  }
}
