import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { executeSql, queryAll, queryOne } from "@/lib/db";
import { deleteUploadedImage } from "@/lib/storage";
import { getWibDateString } from "@/lib/time";

function getCutoffDateWib(daysAgo: number): string {
  const cutoff = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return getWibDateString(cutoff);
}

export async function GET() {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const d30 = getCutoffDateWib(30);
  const d60 = getCutoffDateWib(60);
  const d90 = getCutoffDateWib(90);

  const stats = await queryOne<{
    total_records: string;
    total_uploaded_photos: string;
    older_30d: string;
    older_60d: string;
    older_90d: string;
  }>(
    `SELECT
      COUNT(*)::text AS total_records,
      COUNT(*) FILTER (WHERE photo_url LIKE '/api/uploads/%')::text AS total_uploaded_photos,
      COUNT(*) FILTER (WHERE photo_url LIKE '/api/uploads/%' AND attendance_date <= $1)::text AS older_30d,
      COUNT(*) FILTER (WHERE photo_url LIKE '/api/uploads/%' AND attendance_date <= $2)::text AS older_60d,
      COUNT(*) FILTER (WHERE photo_url LIKE '/api/uploads/%' AND attendance_date <= $3)::text AS older_90d
     FROM attendances`,
    [d30, d60, d90]
  );

  return NextResponse.json({
    totalRecords: Number(stats?.total_records || 0),
    totalUploadedPhotos: Number(stats?.total_uploaded_photos || 0),
    eligible30d: Number(stats?.older_30d || 0),
    eligible60d: Number(stats?.older_60d || 0),
    eligible90d: Number(stats?.older_90d || 0),
  });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const body = (await request.json()) as { retentionDays?: number };
  const retentionDays = Math.max(7, Math.floor(Number(body.retentionDays || 60)));
  const cutoffDate = getCutoffDateWib(retentionDays);

  const targets = await queryAll<{ id: string; photo_url: string }>(
    `SELECT id, photo_url FROM attendances
     WHERE photo_url LIKE '/api/uploads/%' AND attendance_date <= $1`,
    [cutoffDate]
  );

  let cleanedCount = 0;
  for (const row of targets) {
    await deleteUploadedImage(row.photo_url);
    await executeSql("UPDATE attendances SET photo_url = NULL WHERE id = $1", [row.id]);
    cleanedCount++;
  }

  return NextResponse.json({
    cleanedCount,
    retentionDays,
    cutoffDate,
  });
}
