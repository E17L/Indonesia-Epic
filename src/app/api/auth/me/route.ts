import { NextResponse } from "next/server";
import { toErrorResponse } from "@/server/http/api-response";
import { getCurrentSessionUser } from "@/server/services/auth-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await getCurrentSessionUser();
    return NextResponse.json(
      {
        user: user
          ? {
              id: user.id,
              email: user.email,
              fullName: user.fullName,
              role: user.role,
              partnerAgencyId: user.partnerAgencyId,
              isActive: user.isActive,
            }
          : null,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err, "GET /api/auth/me");
  }
}
