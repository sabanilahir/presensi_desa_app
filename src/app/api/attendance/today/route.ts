import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { queryAll, type AttendanceRow } from "@/lib/db";
import { getWibDateString } from "@/lib/time";

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const today = getWibDateString();

  const todayRows = await queryAll<AttendanceRow>(
    `SELECT * FROM attendances
     WHERE user_id = $1 AND attendance_date = $2
     ORDER BY captured_at ASC`,
    [session.userId, today]
  );

  const history = await queryAll<AttendanceRow>(
    `SELECT * FROM attendances
     WHERE user_id = $1
     ORDER BY attendance_date DESC, captured_at DESC
     LIMIT 30`,
    [session.userId]
  );

  return NextResponse.json({
    todayDate: today,
    serverTimeIso: new Date().toISOString(),
    checkIn: todayRows.find((r) => r.check_type === "check_in") || null,
    checkOut: todayRows.find((r) => r.check_type === "check_out") || null,
    history,
  });
}
