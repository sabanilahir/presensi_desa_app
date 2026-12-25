import crypto from "node:crypto";
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { requireAdmin } from "@/lib/admin-auth";
import { executeSql, queryAll } from "@/lib/db";

export async function GET() {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const users = await queryAll(
    `SELECT id, nip_nik, full_name, jabatan, phone, role, device_label, device_bound_at, is_active, created_at
     FROM users ORDER BY role ASC, full_name ASC`
  );

  return NextResponse.json({ users });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = (await request.json()) as {
      nipNik?: string;
      fullName?: string;
      jabatan?: string;
      phone?: string;
      role?: "admin" | "lurah" | "perangkat";
      password?: string;
    };

    if (!body.nipNik || !body.fullName || !body.jabatan) {
      return NextResponse.json(
        { error: "NIP/NIK, Nama Lengkap, dan Jabatan wajib diisi." },
        { status: 400 }
      );
    }

    const id = crypto.randomUUID();
    const passHash = bcrypt.hashSync(body.password || "kelurahan123", 10);

    await executeSql(
      `INSERT INTO users (id, nip_nik, full_name, jabatan, phone, role, password_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        id,
        body.nipNik.trim(),
        body.fullName.trim(),
        body.jabatan.trim(),
        body.phone?.trim() || null,
        body.role || "perangkat",
        passHash,
      ]
    );

    return NextResponse.json({ id }, { status: 201 });
  } catch (error) {
    console.error("Create user error:", error);
    return NextResponse.json(
      { error: "Gagal menambah perangkat (NIP/NIK mungkin sudah terdaftar)." },
      { status: 400 }
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const body = (await request.json()) as {
    userId?: string;
    action?: "reset_device" | "toggle_active";
  };

  if (!body.userId || !body.action) {
    return NextResponse.json({ error: "Payload tidak valid." }, { status: 400 });
  }

  if (body.action === "reset_device") {
    await executeSql(
      "UPDATE users SET bound_device_hash = NULL, device_label = NULL, device_bound_at = NULL WHERE id = $1",
      [body.userId]
    );
  } else if (body.action === "toggle_active") {
    await executeSql(
      "UPDATE users SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END WHERE id = $1",
      [body.userId]
    );
  }

  return NextResponse.json({ ok: true });
}
