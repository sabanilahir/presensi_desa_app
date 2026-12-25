import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { executeSql, queryAll, queryOne } from "@/lib/db";
import { saveBase64Image } from "@/lib/storage";

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isAdmin = session.role === "admin" || session.role === "lurah";

  const rows = isAdmin
    ? await queryAll(
        `SELECT lr.*, u.full_name, u.jabatan, u.nip_nik
         FROM leave_requests lr
         JOIN users u ON u.id = lr.user_id
         ORDER BY lr.created_at DESC
         LIMIT 100`
      )
    : await queryAll(
        `SELECT lr.*, u.full_name, u.jabatan, u.nip_nik
         FROM leave_requests lr
         JOIN users u ON u.id = lr.user_id
         WHERE lr.user_id = $1
         ORDER BY lr.created_at DESC
         LIMIT 50`,
        [session.userId]
      );

  return NextResponse.json({ leaves: rows });
}

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      startDate?: string;
      endDate?: string;
      category?: "izin" | "sakit" | "cuti" | "surat_tugas";
      reason?: string;
      attachmentDataUrl?: string;
    };

    if (
      !body.startDate ||
      !body.endDate ||
      !body.category ||
      !["izin", "sakit", "cuti", "surat_tugas"].includes(body.category) ||
      !body.reason ||
      body.reason.trim().length < 5
    ) {
      return NextResponse.json(
        { error: "Tanggal, kategori, dan alasan izin/tugas wajib diisi lengkap." },
        { status: 400 }
      );
    }

    let attachmentUrl: string | null = null;
    if (body.attachmentDataUrl) {
      attachmentUrl = await saveBase64Image(body.attachmentDataUrl, "leaves");
    }

    const id = crypto.randomUUID();
    await executeSql(
      `INSERT INTO leave_requests (id, user_id, start_date, end_date, category, reason, attachment_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        id,
        session.userId,
        body.startDate,
        body.endDate,
        body.category,
        body.reason.trim(),
        attachmentUrl,
      ]
    );

    const created = await queryOne("SELECT * FROM leave_requests WHERE id = $1", [id]);
    return NextResponse.json({ leave: created }, { status: 201 });
  } catch (error) {
    console.error("Create leave error:", error);
    return NextResponse.json(
      { error: "Gagal mengirim pengajuan izin." },
      { status: 500 }
    );
  }
}
