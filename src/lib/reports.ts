import { queryAll } from "./db";
import { buildGoogleMapsUrl, formatDistance } from "./geo";
import { formatWibShortTime } from "./time";

export interface ReportFilter {
  startDate?: string;
  endDate?: string;
  userId?: string;
  category?: string;
  verificationStatus?: string;
}

export interface ReportRowItem {
  id: string;
  user_id: string;
  nip_nik: string;
  full_name: string;
  jabatan: string;
  attendance_date: string;
  check_type: "check_in" | "check_out";
  latitude: number;
  longitude: number;
  accuracy_meters: number;
  distance_from_office_m: number;
  distance_label: string;
  location_category: "di_kantor" | "dinas_luar";
  poi_name: string | null;
  address_text: string | null;
  activity_note: string | null;
  photo_url: string | null;
  punctuality_status: string;
  late_minutes: number;
  captured_at: string;
  server_received_at: string;
  time_wib: string;
  is_offline_sync: number;
  needs_review: number;
  anomaly_reason: string | null;
  verification_status: string;
  maps_url: string;
}

export async function queryAttendanceReports(
  filter: ReportFilter
): Promise<ReportRowItem[]> {
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (filter.startDate) {
    params.push(filter.startDate);
    conditions.push(`a.attendance_date >= $${params.length}`);
  }
  if (filter.endDate) {
    params.push(filter.endDate);
    conditions.push(`a.attendance_date <= $${params.length}`);
  }
  if (filter.userId && filter.userId !== "all") {
    params.push(filter.userId);
    conditions.push(`a.user_id = $${params.length}`);
  }
  if (filter.category && filter.category !== "all") {
    params.push(filter.category);
    conditions.push(`a.location_category = $${params.length}`);
  }
  if (filter.verificationStatus && filter.verificationStatus !== "all") {
    params.push(filter.verificationStatus);
    conditions.push(`a.verification_status = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const rows = await queryAll<
    Record<string, unknown> & {
      latitude: number;
      longitude: number;
      distance_from_office_m: number;
      captured_at: string;
    }
  >(
    `SELECT
      a.*,
      u.nip_nik,
      u.full_name,
      u.jabatan,
      kl.name AS poi_name
    FROM attendances a
    JOIN users u ON u.id = a.user_id
    LEFT JOIN known_locations kl ON kl.id = a.matched_poi_id
    ${whereClause}
    ORDER BY a.attendance_date DESC, a.captured_at DESC
    LIMIT 500`,
    params
  );

  return rows.map((row) => ({
    ...(row as unknown as ReportRowItem),
    distance_label: formatDistance(row.distance_from_office_m),
    time_wib: formatWibShortTime(row.captured_at),
    maps_url: buildGoogleMapsUrl(row.latitude, row.longitude),
  }));
}
