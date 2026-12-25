import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { executeSql, queryAll, queryOne } from "@/lib/db";

export async function GET() {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const requests = await queryAll(
    `SELECT r.*, u.nip_nik, u.full_name, u.jabatan, u.device_label AS old_device_label
     FROM device_reset_requests r
     JOIN users u ON u.id = r.user_id
     ORDER BY r.created_at DESC
     LIMIT 50`
  );

  return NextResponse.json({ requests });
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const body = (await request.json()) as {
    id?: string;
    decision?: "approved" | "rejected";
  };

  if (!body.id || !body.decision || !["approved", "rejected"].includes(body.decision)) {
    return NextResponse.json({ error: "Keputusan tidak valid." }, { status: 400 });
  }

  const reqRow = await queryOne<{
    id: string;
    user_id: string;
    new_device_hash: string;
    new_device_label: string;
  }>("SELECT * FROM device_reset_requests WHERE id = $1", [body.id]);

  if (!reqRow) {
    return NextResponse.json({ error: "Permintaan tidak ditemukan." }, { status: 404 });
  }

  await executeSql(
    `UPDATE device_reset_requests
     SET status = $1, reviewed_by = $2, reviewed_at = NOW()
     WHERE id = $3`,
    [body.decision, auth.session.userId, body.id]
  );

  if (body.decision === "approved") {
    await executeSql(
      `UPDATE users
       SET bound_device_hash = $1, device_label = $2, device_bound_at = NOW()
       WHERE id = $3`,
      [reqRow.new_device_hash, reqRow.new_device_label, reqRow.user_id]
    );
  }

  return NextResponse.json({ ok: true });
}
