import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { executeSql, queryOne, type UserRow } from "@/lib/db";
import {
  hashDeviceToken,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      nipNik?: string;
      password?: string;
      deviceToken?: string;
      deviceLabel?: string;
    };

    const nipNik = (body.nipNik || "").trim();
    const password = body.password || "";
    const deviceToken = (body.deviceToken || "").trim();
    const deviceLabel = (body.deviceLabel || "Browser Perangkat").slice(0, 120);

    if (!nipNik || !password) {
      return NextResponse.json(
        { error: "NIP/NIK dan kata sandi wajib diisi." },
        { status: 400 }
      );
    }

    const user = await queryOne<UserRow>(
      "SELECT * FROM users WHERE nip_nik = $1",
      [nipNik]
    );

    if (!user || !user.is_active) {
      return NextResponse.json(
        { error: "Akun tidak ditemukan atau dinonaktifkan." },
        { status: 401 }
      );
    }

    const validPass = bcrypt.compareSync(password, user.password_hash);
    if (!validPass) {
      return NextResponse.json(
        { error: "NIP/NIK atau kata sandi salah." },
        { status: 401 }
      );
    }

    if (deviceToken) {
      const incomingHash = hashDeviceToken(deviceToken);

      if (!user.bound_device_hash) {
        await executeSql(
          `UPDATE users
           SET bound_device_hash = $1, device_label = $2, device_bound_at = NOW()
           WHERE id = $3`,
          [incomingHash, deviceLabel, user.id]
        );
      } else if (
        user.role === "perangkat" &&
        user.bound_device_hash !== incomingHash
      ) {
        return NextResponse.json(
          {
            error:
              "Akun ini sudah terikat pada perangkat lain (" +
              (user.device_label || "HP Terdaftar") +
              "). Silakan ajukan Reset Perangkat ke Admin/Sekdes.",
            deviceMismatch: true,
            registeredDevice: user.device_label || "HP Terdaftar",
          },
          { status: 403 }
        );
      }
    }

    const token = signSessionToken({
      userId: user.id,
      nipNik: user.nip_nik,
      fullName: user.full_name,
      role: user.role,
    });

    const response = NextResponse.json({
      user: {
        id: user.id,
        nipNik: user.nip_nik,
        fullName: user.full_name,
        jabatan: user.jabatan,
        role: user.role,
        deviceLabel: user.device_label || deviceLabel,
      },
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan saat proses login." },
      { status: 500 }
    );
  }
}
