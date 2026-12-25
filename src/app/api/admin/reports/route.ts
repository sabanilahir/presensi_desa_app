import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { executeSql, queryOne } from "@/lib/db";
import { queryAttendanceReports } from "@/lib/reports";
import { deleteUploadedImage } from "@/lib/storage";

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const rows = await queryAttendanceReports({
    startDate: searchParams.get("startDate") || undefined,
    endDate: searchParams.get("endDate") || undefined,
    userId: searchParams.get("userId") || undefined,
    category: searchParams.get("category") || undefined,
    verificationStatus: searchParams.get("verificationStatus") || undefined,
  });

  return NextResponse.json({ rows });
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const body = (await request.json()) as {
    id?: string;
    verificationStatus?: "valid" | "flagged" | "rejected";
  };

  if (
    !body.id ||
    !body.verificationStatus ||
    !["valid", "flagged", "rejected"].includes(body.verificationStatus)
  ) {
    return NextResponse.json({ error: "Payload verifikasi tidak valid." }, { status: 400 });
  }

  if (body.verificationStatus === "rejected") {
    const existing = await queryOne<{ photo_url: string | null }>(
      "SELECT photo_url FROM attendances WHERE id = $1",
      [body.id]
    );
    if (existing?.photo_url) {
      await deleteUploadedImage(existing.photo_url);
    }
    await executeSql(
      `UPDATE attendances
       SET verification_status = $1, needs_review = 0, verified_by = $2, photo_url = NULL
       WHERE id = $3`,
      [body.verificationStatus, auth.session.userId, body.id]
    );
  } else {
    await executeSql(
      `UPDATE attendances
       SET verification_status = $1, needs_review = $2, verified_by = $3
       WHERE id = $4`,
      [
        body.verificationStatus,
        body.verificationStatus === "flagged" ? 1 : 0,
        auth.session.userId,
        body.id,
      ]
    );
  }

  return NextResponse.json({ ok: true });
}
