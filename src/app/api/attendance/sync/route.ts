import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  AttendanceValidationError,
  processAttendanceSubmission,
} from "@/lib/attendance-service";
import type { GpsSample } from "@/lib/geo";

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      checkType?: "check_in" | "check_out";
      samples?: GpsSample[];
      activityNote?: string;
      photoDataUrl?: string;
      deviceToken?: string;
      capturedAtIso?: string;
    };

    if (
      !body.checkType ||
      !["check_in", "check_out"].includes(body.checkType) ||
      !Array.isArray(body.samples) ||
      !body.photoDataUrl ||
      !body.capturedAtIso
    ) {
      return NextResponse.json(
        { error: "Payload sinkronisasi offline tidak lengkap." },
        { status: 400 }
      );
    }

    const result = await processAttendanceSubmission({
      userId: session.userId,
      checkType: body.checkType,
      samples: body.samples,
      activityNote: body.activityNote || "",
      photoDataUrl: body.photoDataUrl,
      deviceToken: body.deviceToken || "",
      capturedAtIso: body.capturedAtIso,
      isOfflineSync: true,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof AttendanceValidationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Attendance offline sync error:", error);
    return NextResponse.json(
      { error: "Gagal menyinkronkan presensi offline." },
      { status: 500 }
    );
  }
}
