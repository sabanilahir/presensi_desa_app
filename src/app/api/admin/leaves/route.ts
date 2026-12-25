import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { executeSql } from "@/lib/db";

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const body = (await request.json()) as {
    id?: string;
    status?: "approved" | "rejected";
  };

  if (!body.id || !body.status || !["approved", "rejected"].includes(body.status)) {
    return NextResponse.json({ error: "Status pengajuan tidak valid." }, { status: 400 });
  }

  await executeSql(
    `UPDATE leave_requests
     SET status = $1, approved_by = $2, approved_at = NOW()
     WHERE id = $3`,
    [body.status, auth.session.userId, body.id]
  );

  return NextResponse.json({ ok: true });
}
