import crypto from "node:crypto";
import {
  executeSql,
  queryAll,
  queryOne,
  type AttendanceRow,
  type KnownLocationRow,
  type OfficeSettingsRow,
  type UserRow,
} from "./db";
import {
  checkImpossibleTravel,
  classifyLocation,
  evaluateGpsSamples,
  type GpsSample,
} from "./geo";
import { reverseGeocode } from "./geocode";
import { saveBase64Image } from "./storage";
import { evaluatePunctuality, getWibDateString } from "./time";
import { hashDeviceToken } from "./auth";

export interface SubmitAttendanceInput {
  userId: string;
  checkType: "check_in" | "check_out";
  samples: GpsSample[];
  activityNote: string;
  photoDataUrl?: string | null;
  deviceToken: string;
  capturedAtIso?: string;
  isOfflineSync?: boolean;
}

export interface SubmitAttendanceResult {
  attendance: AttendanceRow;
  classification: {
    locationCategory: "di_kantor" | "dinas_luar";
    distanceFromOfficeM: number;
    matchedPoiName: string | null;
  };
}

export async function processAttendanceSubmission(
  input: SubmitAttendanceInput
): Promise<SubmitAttendanceResult> {
  const user = await queryOne<UserRow>(
    "SELECT * FROM users WHERE id = $1 AND is_active = 1",
    [input.userId]
  );

  if (!user) {
    throw new AttendanceValidationError("Akun perangkat tidak aktif atau tidak ditemukan.", 404);
  }

  const deviceHash = hashDeviceToken(input.deviceToken || "unknown-device");
  if (
    user.role === "perangkat" &&
    user.bound_device_hash &&
    user.bound_device_hash !== deviceHash
  ) {
    throw new AttendanceValidationError(
      "Perangkat tidak cocok dengan HP terdaftar. Ajukan reset perangkat ke Admin.",
      403
    );
  }

  const office = await queryOne<OfficeSettingsRow>(
    "SELECT * FROM office_settings ORDER BY id ASC LIMIT 1"
  );

  if (!office) {
    throw new AttendanceValidationError("Pengaturan kantor kelurahan belum dikonfigurasi.", 500);
  }

  const pois = await queryAll<KnownLocationRow>(
    "SELECT * FROM known_locations WHERE is_active = 1"
  );

  // 1. Validasi multi-sample GPS
  const gpsEval = evaluateGpsSamples(input.samples, office.max_gps_accuracy_m);
  if (gpsEval.isAccuracyRejected) {
    throw new AttendanceValidationError(
      `Akurasi GPS tidak memenuhi syarat (${Math.round(gpsEval.bestSample.accuracy)} m, maksimal ${office.max_gps_accuracy_m} m). Pastikan GPS presisi tinggi aktif dan berada di area terbuka.`,
      422
    );
  }

  // 2. Klasifikasi lokasi (Di Kantor vs Dinas Luar)
  const classification = classifyLocation({
    latitude: gpsEval.bestSample.latitude,
    longitude: gpsEval.bestSample.longitude,
    office,
    knownLocations: pois,
  });

  const cleanNote = (input.activityNote || "").trim();
  if (classification.locationCategory === "dinas_luar" && cleanNote.length < 10) {
    throw new AttendanceValidationError(
      "Presensi di luar radius kantor (Dinas Luar) wajib menyertakan keterangan kegiatan minimal 10 karakter.",
      422
    );
  }

  // 3. Tentukan waktu resmi
  const serverNow = new Date();
  let effectiveTime = serverNow;
  let isOfflineFlag = false;

  if (input.isOfflineSync && input.capturedAtIso) {
    const parsed = new Date(input.capturedAtIso);
    if (!Number.isNaN(parsed.getTime()) && parsed.getTime() <= serverNow.getTime() + 60_000) {
      effectiveTime = parsed;
      isOfflineFlag = true;
    }
  }

  const attendanceDate = getWibDateString(effectiveTime);

  const existing = await queryOne<{ id: string }>(
    "SELECT id FROM attendances WHERE user_id = $1 AND attendance_date = $2 AND check_type = $3",
    [user.id, attendanceDate, input.checkType]
  );

  if (existing) {
    throw new AttendanceValidationError(
      `Anda sudah melakukan ${input.checkType === "check_in" ? "Presensi Masuk" : "Presensi Pulang"} pada tanggal ${attendanceDate}.`,
      409
    );
  }

  // 4. Cek anomali perpindahan (impossible travel)
  const anomalyReasons = [...gpsEval.anomalyFlags];
  const prevAtt = await queryOne<{
    latitude: number;
    longitude: number;
    captured_at: string;
  }>(
    `SELECT latitude, longitude, captured_at FROM attendances
     WHERE user_id = $1 AND attendance_date = $2
     ORDER BY captured_at DESC LIMIT 1`,
    [user.id, attendanceDate]
  );

  if (prevAtt) {
    const travel = checkImpossibleTravel({
      prevLat: prevAtt.latitude,
      prevLon: prevAtt.longitude,
      prevTimeIso: prevAtt.captured_at,
      currLat: gpsEval.bestSample.latitude,
      currLon: gpsEval.bestSample.longitude,
      currTimeIso: effectiveTime.toISOString(),
    });
    if (travel.isAnomaly && travel.reason) {
      anomalyReasons.push(travel.reason);
    }
  }

  if (isOfflineFlag) {
    const delayMin = Math.round(
      (serverNow.getTime() - effectiveTime.getTime()) / 60000
    );
    if (delayMin > 120) {
      anomalyReasons.push(`Sinkronisasi offline tertunda ${delayMin} menit`);
    }
  }

  // 5. Hitung status ketepatan waktu
  const punctuality = evaluatePunctuality({
    checkType: input.checkType,
    timestamp: effectiveTime,
    workStartTime: office.work_start_time,
    workEndTime: office.work_end_time,
    lateToleranceMin: office.late_tolerance_min,
  });

  // 6. Simpan foto ber-watermark (jika ada) & reverse geocode
  const photoUrl = input.photoDataUrl
    ? await saveBase64Image(input.photoDataUrl, "attendances")
    : null;
  const addressText = await reverseGeocode(
    gpsEval.bestSample.latitude,
    gpsEval.bestSample.longitude
  );

  const needsReview = anomalyReasons.length > 0 ? 1 : 0;
  const verificationStatus = needsReview ? "flagged" : "valid";
  const newId = crypto.randomUUID();

  await executeSql(
    `INSERT INTO attendances (
      id, user_id, attendance_date, check_type,
      latitude, longitude, accuracy_meters, distance_from_office_m,
      location_category, matched_poi_id, address_text, activity_note,
      photo_url, punctuality_status, late_minutes,
      captured_at, server_received_at, is_offline_sync,
      device_hash, gps_sample_count, needs_review, anomaly_reason, verification_status
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23)`,
    [
      newId,
      user.id,
      attendanceDate,
      input.checkType,
      gpsEval.bestSample.latitude,
      gpsEval.bestSample.longitude,
      gpsEval.bestSample.accuracy,
      classification.distanceFromOfficeM,
      classification.locationCategory,
      classification.matchedPoiId,
      addressText,
      cleanNote || (classification.matchedPoiName ? `Lokasi: ${classification.matchedPoiName}` : null),
      photoUrl,
      punctuality.punctualityStatus,
      punctuality.lateMinutes,
      effectiveTime.toISOString(),
      serverNow.toISOString(),
      isOfflineFlag ? 1 : 0,
      deviceHash,
      input.samples.length,
      needsReview,
      anomalyReasons.length > 0 ? anomalyReasons.join("; ") : null,
      verificationStatus,
    ]
  );

  const inserted = (await queryOne<AttendanceRow>(
    "SELECT * FROM attendances WHERE id = $1",
    [newId]
  ))!;

  return {
    attendance: inserted,
    classification: {
      locationCategory: classification.locationCategory,
      distanceFromOfficeM: classification.distanceFromOfficeM,
      matchedPoiName: classification.matchedPoiName,
    },
  };
}

export class AttendanceValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
