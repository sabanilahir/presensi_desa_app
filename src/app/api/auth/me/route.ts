import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  queryAll,
  queryOne,
  type KnownLocationRow,
  type OfficeSettingsRow,
  type UserRow,
} from "@/lib/db";

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ user: null }, { status: 401 });
  }

  const user = await queryOne<Omit<UserRow, "password_hash" | "bound_device_hash">>(
    `SELECT id, nip_nik, full_name, jabatan, phone, role, device_label, device_bound_at, is_active
     FROM users WHERE id = $1`,
    [session.userId]
  );

  if (!user || !user.is_active) {
    return NextResponse.json({ user: null }, { status: 401 });
  }

  const office = await queryOne<OfficeSettingsRow>(
    "SELECT * FROM office_settings ORDER BY id ASC LIMIT 1"
  );

  const knownLocations = await queryAll<KnownLocationRow>(
    "SELECT * FROM known_locations WHERE is_active = 1 ORDER BY id ASC"
  );

  return NextResponse.json({
    user: {
      id: user.id,
      nipNik: user.nip_nik,
      fullName: user.full_name,
      jabatan: user.jabatan,
      phone: user.phone,
      role: user.role,
      deviceLabel: user.device_label,
      deviceBoundAt: user.device_bound_at,
    },
    office,
    knownLocations,
  });
}
