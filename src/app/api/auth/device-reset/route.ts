import crypto from "node:crypto";
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { executeSql, queryOne, type UserRow } from "@/lib/db";
import { hashDeviceToken } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      nipNik?: string;
      password?: string;
      deviceToken?: string;
      deviceLabel?: string;
      reason?: string;
    };

    const nipNik = (body.nipNik || "").trim();
    const password = body.password || "";
    const deviceToken = (body.deviceToken || "").trim();
    const deviceLabel = (body.deviceLabel || "Perangkat Baru").slice(0, 120);
    const reason = (body.reason || "").trim();

    if (!nipNik || !password || !deviceToken || reason.length < 5) {
      return NextResponse.json(
        { error: "Lengkapi NIP/NIK, sandi, dan alasan penggantian perangkat." },
        { status: 400 }
      );
    }

    const user = await queryOne<UserRow>(
      "SELECT * FROM users WHERE nip_nik = $1 AND is_active = 1",
      [nipNik]
    );

    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      return NextResponse.json(
        { error: "NIP/NIK atau kata sandi tidak valid." },
        { status: 401 }
      );
    }

    const newHash = hashDeviceToken(deviceToken);
    await executeSql(
      `INSERT INTO device_reset_requests (id, user_id, new_device_hash, new_device_label, reason)
       VALUES ($1, $2, $3, $4, $5)`,
      [crypto.randomUUID(), user.id, newHash, deviceLabel, reason]
    );

    return NextResponse.json(
      {
        message:
          "Permintaan reset perangkat berhasil dikirim. Hubungi Admin/Sekdes untuk persetujuan.",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Device reset request error:", error);
    return NextResponse.json(
      { error: "Gagal mengirim permintaan reset perangkat." },
      { status: 500 }
    );
  }
}
