-- Skema PostgreSQL Portabel untuk Aplikasi Presensi Kelurahan
-- Kompatibel dengan Neon Postgres (Vercel) dan PostgreSQL lokal pada VPS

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
