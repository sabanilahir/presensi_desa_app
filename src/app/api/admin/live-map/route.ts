import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import {
  queryAll,
  queryOne,
  type KnownLocationRow,
  type OfficeSettingsRow,
} from "@/lib/db";
import { queryAttendanceReports } from "@/lib/reports";
import { getWibDateString } from "@/lib/time";

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const date = searchParams.get("date") || getWibDateString();

  const [office, knownLocations, totalStaff, records, pendingLeaves, pendingResets] =
    await Promise.all([
      queryOne<OfficeSettingsRow>("SELECT * FROM office_settings ORDER BY id ASC LIMIT 1"),
      queryAll<KnownLocationRow>("SELECT * FROM known_locations WHERE is_active = 1"),
      queryOne<{ cnt: string }>(
        "SELECT COUNT(*)::text AS cnt FROM users WHERE is_active = 1 AND role = 'perangkat'"
      ),
      queryAttendanceReports({ startDate: date, endDate: date }),
      queryOne<{ cnt: string }>(
        "SELECT COUNT(*)::text AS cnt FROM leave_requests WHERE status = 'pending'"
      ),
      queryOne<{ cnt: string }>(
        "SELECT COUNT(*)::text AS cnt FROM device_reset_requests WHERE status = 'pending'"
      ),
    ]);

  const checkIns = records.filter((r) => r.check_type === "check_in");
  const diKantorCount = checkIns.filter((r) => r.location_category === "di_kantor").length;
  const dinasLuarCount = checkIns.filter((r) => r.location_category === "dinas_luar").length;
  const terlambatCount = checkIns.filter((r) => r.punctuality_status === "terlambat").length;
  const flaggedCount = records.filter((r) => r.needs_review === 1).length;

  return NextResponse.json({
    date,
    office,
    knownLocations,
    stats: {
      totalPerangkat: Number(totalStaff?.cnt || 0),
      hadirHariIni: checkIns.length,
      diKantor: diKantorCount,
      dinasLuar: dinasLuarCount,
      terlambat: terlambatCount,
      flagged: flaggedCount,
      pendingLeaves: Number(pendingLeaves?.cnt || 0),
      pendingDeviceResets: Number(pendingResets?.cnt || 0),
    },
    pins: records,
  });
}
