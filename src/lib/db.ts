import crypto from "node:crypto";
import { Pool } from "pg";
import { attachDatabasePool } from "@vercel/functions";
import bcrypt from "bcryptjs";
import { getWibDateString } from "./time";

export interface OfficeSettingsRow {
  id: number;
  kelurahan_name: string;
  office_address: string;
  latitude: number;
  longitude: number;
  office_radius_m: number;
  max_gps_accuracy_m: number;
  work_start_time: string;
  work_end_time: string;
  late_tolerance_min: number;
  updated_at: string;
}

export interface KnownLocationRow {
  id: number;
  name: string;
  category: string;
  latitude: number;
  longitude: number;
  radius_m: number;
  is_active: number;
}

export interface UserRow {
  id: string;
  nip_nik: string;
  full_name: string;
  jabatan: string;
  phone: string | null;
  role: "admin" | "lurah" | "perangkat";
  password_hash: string;
  bound_device_hash: string | null;
  device_label: string | null;
  device_bound_at: string | null;
  is_active: number;
  created_at: string;
}

export interface AttendanceRow {
  id: string;
  user_id: string;
  attendance_date: string;
  check_type: "check_in" | "check_out";
  latitude: number;
  longitude: number;
  accuracy_meters: number;
  distance_from_office_m: number;
  location_category: "di_kantor" | "dinas_luar";
  matched_poi_id: number | null;
  address_text: string | null;
  activity_note: string | null;
  photo_url: string;
  punctuality_status: "tepat_waktu" | "terlambat" | "pulang_cepat" | "normal";
  late_minutes: number;
  captured_at: string;
  server_received_at: string;
  is_offline_sync: number;
  device_hash: string;
  gps_sample_count: number;
  needs_review: number;
  anomaly_reason: string | null;
  verified_by: string | null;
  verification_status: "valid" | "flagged" | "rejected";
  created_at: string;
}

export interface LeaveRequestRow {
  id: string;
  user_id: string;
  start_date: string;
  end_date: string;
  category: "izin" | "sakit" | "cuti" | "surat_tugas";
  reason: string;
  attachment_url: string | null;
  status: "pending" | "approved" | "rejected";
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
}

let _pool: Pool | null = null;
let _initPromise: Promise<void> | null = null;

function getPool(): Pool {
  if (!_pool) {
    const connectionString =
      process.env.DATABASE_URL_POOLED ?? process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error(
        "DATABASE_URL belum dikonfigurasi. Atur DATABASE_URL di .env.local atau Vercel Environment Variables."
      );
    }
    _pool = new Pool({ connectionString, max: 10 });
    attachDatabasePool(_pool);
  }
  return _pool;
}

async function initSchemaAndSeed(): Promise<void> {
  const pool = getPool();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS office_settings (
      id                  SERIAL PRIMARY KEY,
      kelurahan_name      TEXT NOT NULL,
      office_address      TEXT NOT NULL,
      latitude            DOUBLE PRECISION NOT NULL,
      longitude           DOUBLE PRECISION NOT NULL,
      office_radius_m     INTEGER NOT NULL DEFAULT 100,
      max_gps_accuracy_m  INTEGER NOT NULL DEFAULT 75,
      work_start_time     TEXT NOT NULL DEFAULT '07:30:00',
      work_end_time       TEXT NOT NULL DEFAULT '16:00:00',
      late_tolerance_min  INTEGER NOT NULL DEFAULT 15,
      updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS known_locations (
      id          SERIAL PRIMARY KEY,
      name        TEXT NOT NULL,
      category    TEXT NOT NULL,
      latitude    DOUBLE PRECISION NOT NULL,
      longitude   DOUBLE PRECISION NOT NULL,
      radius_m    INTEGER NOT NULL DEFAULT 100,
      is_active   INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS users (
      id                TEXT PRIMARY KEY,
      nip_nik           TEXT UNIQUE NOT NULL,
      full_name         TEXT NOT NULL,
      jabatan           TEXT NOT NULL,
      phone             TEXT,
      role              TEXT NOT NULL DEFAULT 'perangkat',
      password_hash     TEXT NOT NULL,
      bound_device_hash TEXT,
      device_label      TEXT,
      device_bound_at   TIMESTAMPTZ,
      is_active         INTEGER NOT NULL DEFAULT 1,
      created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS device_reset_requests (
      id               TEXT PRIMARY KEY,
      user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      new_device_hash  TEXT NOT NULL,
      new_device_label TEXT NOT NULL,
      reason           TEXT NOT NULL,
      status           TEXT NOT NULL DEFAULT 'pending',
      reviewed_by      TEXT REFERENCES users(id),
      reviewed_at      TIMESTAMPTZ,
      created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS attendances (
      id                     TEXT PRIMARY KEY,
      user_id                TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      attendance_date        TEXT NOT NULL,
      check_type             TEXT NOT NULL,
      latitude               DOUBLE PRECISION NOT NULL,
      longitude              DOUBLE PRECISION NOT NULL,
      accuracy_meters        DOUBLE PRECISION NOT NULL,
      distance_from_office_m DOUBLE PRECISION NOT NULL,
      location_category      TEXT NOT NULL,
      matched_poi_id         INTEGER REFERENCES known_locations(id),
      address_text           TEXT,
      activity_note          TEXT,
      photo_url              TEXT NOT NULL,
      punctuality_status     TEXT NOT NULL,
      late_minutes           INTEGER NOT NULL DEFAULT 0,
      captured_at            TEXT NOT NULL,
      server_received_at     TEXT NOT NULL,
      is_offline_sync        INTEGER NOT NULL DEFAULT 0,
      device_hash            TEXT NOT NULL,
      gps_sample_count       INTEGER NOT NULL DEFAULT 1,
      needs_review           INTEGER NOT NULL DEFAULT 0,
      anomaly_reason         TEXT,
      verified_by            TEXT REFERENCES users(id),
      verification_status    TEXT NOT NULL DEFAULT 'valid',
      created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (user_id, attendance_date, check_type)
    );

    CREATE INDEX IF NOT EXISTS idx_attendances_date ON attendances (attendance_date DESC);
    CREATE INDEX IF NOT EXISTS idx_attendances_user_date ON attendances (user_id, attendance_date DESC);

    CREATE TABLE IF NOT EXISTS leave_requests (
      id             TEXT PRIMARY KEY,
      user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      start_date     TEXT NOT NULL,
      end_date       TEXT NOT NULL,
      category       TEXT NOT NULL,
      reason         TEXT NOT NULL,
      attachment_url TEXT,
      status         TEXT NOT NULL DEFAULT 'pending',
      approved_by    TEXT REFERENCES users(id),
      approved_at    TIMESTAMPTZ,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS geocode_cache (
      coord_key    TEXT PRIMARY KEY,
      address_text TEXT NOT NULL,
      cached_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const countRes = await pool.query<{ cnt: string }>(
    "SELECT COUNT(*)::text AS cnt FROM office_settings"
  );
  if (Number(countRes.rows[0]?.cnt || 0) > 0) return;

  await pool.query(
    `INSERT INTO office_settings (
      kelurahan_name, office_address, latitude, longitude,
      office_radius_m, max_gps_accuracy_m, work_start_time, work_end_time, late_tolerance_min
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      "Kelurahan Sukamaju",
      "Jl. Merdeka No. 12, Kec. Sukamaju",
      -6.914744,
      107.60981,
      100,
      75,
      "07:30:00",
      "16:00:00",
      15,
    ]
  );

  await pool.query(
    `INSERT INTO known_locations (name, category, latitude, longitude, radius_m)
     VALUES
       ($1, $2, $3, $4, $5),
       ($6, $7, $8, $9, $10),
       ($11, $12, $13, $14, $15)`,
    [
      "Kantor Kecamatan Sukamaju",
      "kecamatan",
      -6.9092,
      107.6145,
      120,
      "Balai RW 03 Dusun Krajan",
      "balai_rw",
      -6.9188,
      107.6042,
      80,
      "Poskesdes Melati",
      "posko",
      -6.9125,
      107.6015,
      80,
    ]
  );

  const defaultPassHash = bcrypt.hashSync("kelurahan123", 10);
  const adminId = crypto.randomUUID();
  const sekdesId = crypto.randomUUID();
  const kasiId = crypto.randomUUID();
  const kadusId = crypto.randomUUID();

  await pool.query(
    `INSERT INTO users (id, nip_nik, full_name, jabatan, phone, role, password_hash)
     VALUES
       ($1, $2, $3, $4, $5, $6, $7),
       ($8, $9, $10, $11, $12, $13, $14),
       ($15, $16, $17, $18, $19, $20, $21),
       ($22, $23, $24, $25, $26, $27, $28)
     ON CONFLICT (nip_nik) DO NOTHING`,
    [
      adminId,
      "198501012010011001",
      "H. Ahmad Fauzi, S.Sos",
      "Lurah / Admin Kelurahan",
      "081234567801",
      "admin",
      defaultPassHash,
      sekdesId,
      "199003152015021002",
      "Budi Santoso",
      "Sekretaris Kelurahan",
      "081234567802",
      "perangkat",
      defaultPassHash,
      kasiId,
      "199407212019032004",
      "Siti Aminah",
      "Kasi Pelayanan & Kesejahteraan",
      "081234567803",
      "perangkat",
      defaultPassHash,
      kadusId,
      "199211082018011003",
      "Dedi Kurniawan",
      "Kepala Dusun II",
      "081234567804",
      "perangkat",
      defaultPassHash,
    ]
  );

  const today = getWibDateString();
  await pool.query(
    `INSERT INTO attendances (
      id, user_id, attendance_date, check_type,
      latitude, longitude, accuracy_meters, distance_from_office_m,
      location_category, matched_poi_id, address_text, activity_note,
      photo_url, punctuality_status, late_minutes,
      captured_at, server_received_at, is_offline_sync,
      device_hash, gps_sample_count, needs_review, verification_status
    ) VALUES
      ($1, $2, $3, 'check_in', -6.91481, 107.60978, 14.5, 8.1, 'di_kantor', NULL,
       'Jl. Merdeka No. 12, Kelurahan Sukamaju', 'Apel pagi & pelayanan administrasi kependudukan',
       '/demo-selfie.svg', 'tepat_waktu', 0, $4, $5, 0, 'seed-device-sekdes', 3, 0, 'valid'),
      ($6, $7, $8, 'check_in', -6.90922, 107.61453, 18.2, 808.4, 'dinas_luar', 1,
       'Jl. Raya Kecamatan No. 4, Sukamaju', 'Rapat koordinasi penyaluran BLT & data DTKS di Kantor Kecamatan',
       '/demo-selfie.svg', 'tepat_waktu', 0, $9, $10, 0, 'seed-device-kasi', 4, 0, 'valid'),
      ($11, $12, $13, 'check_in', -6.91885, 107.60424, 24.0, 767.3, 'dinas_luar', 2,
       'Lingkungan Balai RW 03 Dusun Krajan, Sukamaju', 'Monitoring kerja bakti & pendataan warga kurang mampu',
       '/demo-selfie.svg', 'terlambat', 19, $14, $15, 1, 'seed-device-kadus', 3, 0, 'valid')`,
    [
      crypto.randomUUID(),
      sekdesId,
      today,
      `${today}T00:25:00.000Z`,
      `${today}T00:25:02.000Z`,
      crypto.randomUUID(),
      kasiId,
      today,
      `${today}T00:38:00.000Z`,
      `${today}T00:38:04.000Z`,
      crypto.randomUUID(),
      kadusId,
      today,
      `${today}T00:49:00.000Z`,
      `${today}T01:05:00.000Z`,
    ]
  );

  await pool.query(
    `INSERT INTO leave_requests (id, user_id, start_date, end_date, category, reason, status)
     VALUES ($1, $2, $3, $4, 'surat_tugas', $5, 'pending')`,
    [
      crypto.randomUUID(),
      kadusId,
      today,
      today,
      "Peninjauan lokasi perbaikan drainase RW 05 bersama tim PU",
    ]
  );
}

export async function ensureDbInitialized(): Promise<Pool> {
  if (!_initPromise) {
    _initPromise = initSchemaAndSeed().catch((err) => {
      _initPromise = null;
      throw err;
    });
  }
  await _initPromise;
  return getPool();
}

export async function queryAll<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = []
): Promise<T[]> {
  const pool = await ensureDbInitialized();
  const result = await pool.query(text, params);
  return result.rows as T[];
}

export async function queryOne<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = []
): Promise<T | undefined> {
  const rows = await queryAll<T>(text, params);
  return rows[0];
}

export async function executeSql(
  text: string,
  params: unknown[] = []
): Promise<void> {
  const pool = await ensureDbInitialized();
  await pool.query(text, params);
}
