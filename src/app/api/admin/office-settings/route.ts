import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { executeSql, queryAll, queryOne } from "@/lib/db";

export async function GET() {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const [office, knownLocations] = await Promise.all([
    queryOne("SELECT * FROM office_settings ORDER BY id ASC LIMIT 1"),
    queryAll("SELECT * FROM known_locations ORDER BY id ASC"),
  ]);

  return NextResponse.json({ office, knownLocations });
}

export async function PUT(request: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const body = (await request.json()) as {
    kelurahan_name: string;
    office_address: string;
    latitude: number;
    longitude: number;
    office_radius_m: number;
    max_gps_accuracy_m: number;
    work_start_time: string;
    work_end_time: string;
    late_tolerance_min: number;
  };

  await executeSql(
    `UPDATE office_settings
     SET kelurahan_name = $1, office_address = $2, latitude = $3, longitude = $4,
         office_radius_m = $5, max_gps_accuracy_m = $6,
         work_start_time = $7, work_end_time = $8, late_tolerance_min = $9,
         updated_at = NOW()
     WHERE id = (SELECT id FROM office_settings ORDER BY id ASC LIMIT 1)`,
    [
      body.kelurahan_name,
      body.office_address,
      Number(body.latitude),
      Number(body.longitude),
      Number(body.office_radius_m),
      Number(body.max_gps_accuracy_m),
      body.work_start_time,
      body.work_end_time,
      Number(body.late_tolerance_min),
    ]
  );

  return NextResponse.json({ ok: true });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const body = (await request.json()) as {
    name?: string;
    category?: string;
    latitude?: number;
    longitude?: number;
    radius_m?: number;
  };

  if (!body.name || !Number.isFinite(body.latitude) || !Number.isFinite(body.longitude)) {
    return NextResponse.json({ error: "Nama dan koordinat POI wajib diisi." }, { status: 400 });
  }

  await executeSql(
    `INSERT INTO known_locations (name, category, latitude, longitude, radius_m)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      body.name.trim(),
      body.category || "lainnya",
      Number(body.latitude),
      Number(body.longitude),
      Number(body.radius_m || 100),
    ]
  );

  return NextResponse.json({ ok: true }, { status: 201 });
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ID wajib." }, { status: 400 });

  await executeSql("DELETE FROM known_locations WHERE id = $1", [Number(id)]);
  return NextResponse.json({ ok: true });
}
