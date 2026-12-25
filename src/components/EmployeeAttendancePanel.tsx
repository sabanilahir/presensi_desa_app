"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Clock,
  Crosshair,
  FileText,
  History,
  MapPin,
  RefreshCw,
  Send,
  WifiOff,
  ExternalLink,
  AlertCircle,
} from "lucide-react";
import LeafletMap, { type MapPin as LeafletPin } from "./LeafletMap";
import {
  buildGoogleMapsUrl,
  classifyLocation,
  formatDistance,
  type GpsSample,
  type KnownLocationItem,
  type OfficeLocationConfig,
} from "@/lib/geo";
import { getOrCreateDeviceToken } from "@/lib/client-device";
import { captureWatermarkedSelfie } from "@/lib/watermark";
import { enqueueOfflineAttendance } from "@/lib/offline-queue";
import { formatWibShortTime } from "@/lib/time";

export interface CurrentUser {
  id: string;
  nipNik: string;
  fullName: string;
  jabatan: string;
  role: "admin" | "lurah" | "perangkat";
  deviceLabel: string | null;
}

interface AttendanceRecord {
  id: string;
  attendance_date: string;
  check_type: "check_in" | "check_out";
  latitude: number;
  longitude: number;
  accuracy_meters: number;
  distance_from_office_m: number;
  location_category: "di_kantor" | "dinas_luar";
  address_text: string | null;
  activity_note: string | null;
  photo_url: string | null;
  punctuality_status: string;
  late_minutes: number;
  captured_at: string;
  is_offline_sync: number;
  verification_status: string;
}

interface LeaveItem {
  id: string;
  start_date: string;
  end_date: string;
  category: string;
  reason: string;
  status: string;
}

interface EmployeeAttendancePanelProps {
  user: CurrentUser;
  office: OfficeLocationConfig & {
    kelurahan_name: string;
    office_address: string;
    max_gps_accuracy_m: number;
    work_start_time: string;
    work_end_time: string;
  };
  knownLocations: KnownLocationItem[];
  isOnline: boolean;
  onOfflineQueueChanged: () => void;
}

export default function EmployeeAttendancePanel({
  user,
  office,
  knownLocations,
  isOnline,
  onOfflineQueueChanged,
}: EmployeeAttendancePanelProps) {
  const [subTab, setSubTab] = useState<"absen" | "riwayat" | "izin">("absen");
  const [nowStr, setNowStr] = useState("");
  const [checkIn, setCheckIn] = useState<AttendanceRecord | null>(null);
  const [checkOut, setCheckOut] = useState<AttendanceRecord | null>(null);
  const [history, setHistory] = useState<AttendanceRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveItem[]>([]);

  // GPS state
  const [samples, setSamples] = useState<GpsSample[]>([]);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  // Camera state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [selfieDataUrl, setSelfieDataUrl] = useState<string | null>(null);

  // Form state
  const [checkType, setCheckType] = useState<"check_in" | "check_out">("check_in");
  const [activityNote, setActivityNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Leave form state
  const [leaveCategory, setLeaveCategory] = useState<"izin" | "sakit" | "cuti" | "surat_tugas">("izin");
  const [leaveStart, setLeaveStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveEnd, setLeaveEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveReason, setLeaveReason] = useState("");

  useEffect(() => {
    const updateClock = () => {
      setNowStr(
        new Date().toLocaleTimeString("id-ID", {
          timeZone: "Asia/Jakarta",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }) + " WIB"
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  const loadPersonalData = useCallback(async () => {
    try {
      const [attRes, leaveRes] = await Promise.all([
        fetch("/api/attendance/today"),
        fetch("/api/leaves"),
      ]);
      if (attRes.ok) {
        const data = (await attRes.json()) as {
          checkIn: AttendanceRecord | null;
          checkOut: AttendanceRecord | null;
          history: AttendanceRecord[];
        };
        setCheckIn(data.checkIn);
        setCheckOut(data.checkOut);
        setHistory(data.history || []);
        if (data.checkIn && !data.checkOut) {
          setCheckType("check_out");
        }
      }
      if (leaveRes.ok) {
        const lData = (await leaveRes.json()) as { leaves: LeaveItem[] };
        setLeaves(lData.leaves || []);
      }
    } catch {
      // Tetap bisa berjalan saat offline
    }
  }, []);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      void loadPersonalData();
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [loadPersonalData]);

  // Stop camera on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const bestSample = useMemo(() => {
    if (samples.length === 0) return null;
    return [...samples].sort((a, b) => a.accuracy - b.accuracy)[0];
  }, [samples]);

  const locationPreview = useMemo(() => {
    if (!bestSample) return null;
    return classifyLocation({
      latitude: bestSample.latitude,
      longitude: bestSample.longitude,
      office,
      knownLocations,
    });
  }, [bestSample, office, knownLocations]);

  const mapPins = useMemo<LeafletPin[]>(() => {
    if (!bestSample || !locationPreview) return [];
    return [
      {
        id: "current-pos",
        label: "Posisi Anda Saat Ini",
        subLabel:
          locationPreview.locationCategory === "di_kantor"
            ? "Di Radius Kantor"
            : "Luar Kantor (Dinas Luar)",
        latitude: bestSample.latitude,
        longitude: bestSample.longitude,
        color: locationPreview.locationCategory === "di_kantor" ? "blue" : "amber",
        distanceText: formatDistance(locationPreview.distanceFromOfficeM),
      },
    ];
  }, [bestSample, locationPreview]);

  function captureGpsMultiSample() {
    if (!("geolocation" in navigator)) {
      setGpsError("Browser ini tidak mendukung Geolocation GPS.");
      return;
    }

    setGpsLoading(true);
    setGpsError(null);
    const collected: GpsSample[] = [];

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        collected.push({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          timestamp: Date.now(),
        });
        setSamples([...collected]);
        if (collected.length >= 3) {
          navigator.geolocation.clearWatch(watchId);
          setGpsLoading(false);
        }
      },
      (err) => {
        navigator.geolocation.clearWatch(watchId);
        setGpsLoading(false);
        setGpsError(
          err.code === 1
            ? "Izin lokasi ditolak. Aktifkan izin GPS pada browser Anda."
            : "Gagal mengunci sinyal GPS (" + err.message + ")."
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );

    setTimeout(() => {
      navigator.geolocation.clearWatch(watchId);
      setGpsLoading(false);
    }, 4500);
  }

  function applyDesktopTestCoords(mode: "kantor" | "dinas") {
    const baseLat = mode === "kantor" ? office.latitude + 0.0001 : office.latitude + 0.0055;
    const baseLon = mode === "kantor" ? office.longitude - 0.0001 : office.longitude + 0.0047;
    const simulated: GpsSample[] = [0, 1, 2].map((idx) => ({
      latitude: Number((baseLat + idx * 0.000012).toFixed(6)),
      longitude: Number((baseLon - idx * 0.000009).toFixed(6)),
      accuracy: 12.4 + idx * 0.7,
      timestamp: Date.now() + idx * 600,
    }));
    setSamples(simulated);
    setGpsError(null);
  }

  async function startCamera() {
    setCameraError(null);
    setSelfieDataUrl(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 540 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => undefined);
        }
      }, 60);
    } catch {
      setCameraError(
        "Kamera tidak dapat diakses. Berikan izin kamera atau gunakan perangkat dengan kamera."
      );
    }
  }

  function takeSelfie() {
    if (!videoRef.current || !bestSample || !locationPreview) {
      setFeedback({
        type: "err",
        text: "Ambil koordinat GPS terlebih dahulu sebelum mengambil foto selfie.",
      });
      return;
    }

    const label =
      locationPreview.locationCategory === "di_kantor"
        ? `DI KANTOR (${formatDistance(locationPreview.distanceFromOfficeM)})`
        : `DINAS LUAR (${formatDistance(locationPreview.distanceFromOfficeM)})`;

    const dataUrl = captureWatermarkedSelfie(videoRef.current, {
      fullName: user.fullName,
      jabatan: user.jabatan,
      latitude: bestSample.latitude,
      longitude: bestSample.longitude,
      accuracyMeters: bestSample.accuracy,
      locationLabel: label,
      capturedAt: new Date(),
    });

    setSelfieDataUrl(dataUrl);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }

  // Helper foto simulasi hanya jika perangkat uji tidak punya webcam fisik
  function captureFallbackTestSelfie() {
    if (!bestSample || !locationPreview) return;
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(0, 0, 640, 480);
    ctx.fillStyle = "#475569";
    ctx.beginPath();
    ctx.arc(320, 170, 72, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(320, 380, 130, Math.PI, 0);
    ctx.fill();

    ctx.fillStyle = "rgba(15,23,42,0.82)";
    ctx.fillRect(0, 382, 640, 98);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 18px sans-serif";
    ctx.fillText(`${user.fullName} — ${user.jabatan}`, 16, 412);
    ctx.fillStyle = "#5eead4";
    ctx.font = "bold 14px monospace";
    ctx.fillText(
      `${locationPreview.locationCategory.toUpperCase()} • ${new Date().toLocaleTimeString(
        "id-ID"
      )} WIB`,
      16,
      436
    );
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "13px monospace";
    ctx.fillText(
      `GPS: ${bestSample.latitude.toFixed(6)}, ${bestSample.longitude.toFixed(6)}`,
      16,
      460
    );
    const webpUrl = canvas.toDataURL("image/webp", 0.68);
    setSelfieDataUrl(
      webpUrl.startsWith("data:image/webp")
        ? webpUrl
        : canvas.toDataURL("image/jpeg", 0.72)
    );
    setCameraError(null);
  }

  async function handleSubmitAttendance() {
    setFeedback(null);
    if (!bestSample || !locationPreview) {
      setFeedback({ type: "err", text: "Silakan ambil koordinat GPS terlebih dahulu." });
      return;
    }
    if (
      locationPreview.locationCategory === "dinas_luar" &&
      activityNote.trim().length < 10
    ) {
      setFeedback({
        type: "err",
        text: "Presensi di luar kantor wajib mengisi keterangan kegiatan minimal 10 karakter.",
      });
      return;
    }

    const deviceToken = getOrCreateDeviceToken();
    const capturedAtIso = new Date().toISOString();

    const saveToOfflineQueue = async () => {
      await enqueueOfflineAttendance({
        id: crypto.randomUUID(),
        checkType,
        samples,
        activityNote: activityNote.trim(),
        photoDataUrl: selfieDataUrl,
        deviceToken,
        capturedAtIso,
        previewLabel: `${
          checkType === "check_in" ? "Masuk" : "Pulang"
        } • ${formatDistance(locationPreview.distanceFromOfficeM)}`,
      });
      onOfflineQueueChanged();
      setSelfieDataUrl(null);
      setActivityNote("");
      setFeedback({
        type: "ok",
        text: "Sinyal offline/lemah: Presensi disimpan ke antrean lokal (IndexedDB) dan akan otomatis terkirim saat online.",
      });
    };

    if (!isOnline) {
      await saveToOfflineQueue();
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/attendance/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkType,
          samples,
          activityNote: activityNote.trim(),
          photoDataUrl: selfieDataUrl,
          deviceToken,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        classification?: {
          locationCategory: string;
          distanceFromOfficeM: number;
          matchedPoiName: string | null;
        };
      };

      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Presensi ditolak." });
        return;
      }

      setFeedback({
        type: "ok",
        text: `Presensi berhasil dicatat! Kategori: ${
          data.classification?.locationCategory === "di_kantor"
            ? "Di Kantor"
            : "Dinas Luar"
        } (${formatDistance(data.classification?.distanceFromOfficeM || 0)} dari kantor).`,
      });
      setSelfieDataUrl(null);
      setActivityNote("");
      await loadPersonalData();
    } catch {
      await saveToOfflineQueue();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitLeave(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await fetch("/api/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startDate: leaveStart,
          endDate: leaveEnd,
          category: leaveCategory,
          reason: leaveReason,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Gagal mengirim pengajuan." });
        return;
      }
      setLeaveReason("");
      setFeedback({ type: "ok", text: "Pengajuan izin / surat tugas berhasil dikirim." });
      await loadPersonalData();
    } catch {
      setFeedback({ type: "err", text: "Gagal terhubung ke server." });
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-5 space-y-5">
      {/* Sub-Navigasi Perangkat */}
      <div className="flex bg-white p-1 rounded-xl border border-slate-200 shadow-xs">
        <button
          onClick={() => setSubTab("absen")}
          className={`flex-1 py-2 px-3 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === "absen"
              ? "bg-teal-700 text-white"
              : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          <MapPin className="w-4 h-4" />
          Presensi Sekarang
        </button>
        <button
          onClick={() => setSubTab("riwayat")}
          className={`flex-1 py-2 px-3 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === "riwayat"
              ? "bg-teal-700 text-white"
              : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          <History className="w-4 h-4" />
          Riwayat ({history.length})
        </button>
        <button
          onClick={() => setSubTab("izin")}
          className={`flex-1 py-2 px-3 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
            subTab === "izin"
              ? "bg-teal-700 text-white"
              : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          <FileText className="w-4 h-4" />
          Izin / Tugas
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-sm flex items-start gap-2.5 ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {subTab === "absen" && (
        <div className="space-y-4">
          {/* Jam & Ringkasan Hari Ini */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-xs text-slate-500 font-medium">
                {user.fullName} • {user.jabatan}
              </div>
              <div className="text-2xl font-bold font-mono text-slate-900 mt-0.5 flex items-center gap-2">
                <Clock className="w-5 h-5 text-teal-700" />
                {nowStr || "--:--:-- WIB"}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Jam Kerja: {office.work_start_time.slice(0, 5)} –{" "}
                {office.work_end_time.slice(0, 5)} WIB • Radius Kantor:{" "}
                {office.office_radius_m} m
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div
                className={`p-2.5 rounded-xl border ${
                  checkIn
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-slate-50 border-slate-200 text-slate-500"
                }`}
              >
                <div className="font-semibold">Masuk</div>
                <div className="font-mono mt-0.5">
                  {checkIn ? formatWibShortTime(checkIn.captured_at) : "Belum"}
                </div>
              </div>
              <div
                className={`p-2.5 rounded-xl border ${
                  checkOut
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-slate-50 border-slate-200 text-slate-500"
                }`}
              >
                <div className="font-semibold">Pulang</div>
                <div className="font-mono mt-0.5">
                  {checkOut ? formatWibShortTime(checkOut.captured_at) : "Belum"}
                </div>
              </div>
            </div>
          </div>

          {/* Langkah 1: Tipe & Kunci Koordinat GPS */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <Crosshair className="w-4 h-4 text-teal-700" />
                1. Kunci Koordinat GPS (Multi-Sample)
              </h2>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setCheckType("check_in")}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    checkType === "check_in"
                      ? "bg-teal-700 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  Absen Masuk
                </button>
                <button
                  type="button"
                  onClick={() => setCheckType("check_out")}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    checkType === "check_out"
                      ? "bg-teal-700 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  Absen Pulang
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={captureGpsMultiSample}
                disabled={gpsLoading}
                className="px-3.5 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${gpsLoading ? "animate-spin" : ""}`} />
                {gpsLoading ? "Mengambil 3 Sampel GPS..." : "Ambil Koordinat GPS Sekarang"}
              </button>
              <button
                type="button"
                onClick={() => applyDesktopTestCoords("kantor")}
                className="px-3 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-medium cursor-pointer"
                title="Gunakan bila menguji dari komputer desktop tanpa modul GPS"
              >
                Simulasi Uji: Di Kantor
              </button>
              <button
                type="button"
                onClick={() => applyDesktopTestCoords("dinas")}
                className="px-3 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-medium cursor-pointer"
                title="Gunakan bila menguji skenario Dinas Luar dari komputer desktop"
              >
                Simulasi Uji: Dinas Luar
              </button>
            </div>

            {gpsError && (
              <div className="text-xs text-red-700 bg-red-50 p-2.5 rounded-lg border border-red-200">
                {gpsError}
              </div>
            )}

            {bestSample && locationPreview && (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-mono text-slate-800 font-semibold">
                      {bestSample.latitude.toFixed(6)}, {bestSample.longitude.toFixed(6)}
                    </div>
                    <div className="text-slate-500">
                      Akurasi ±{Math.round(bestSample.accuracy)} m ({samples.length} sampel) • Jarak dari Kantor:{" "}
                      <b>{formatDistance(locationPreview.distanceFromOfficeM)}</b>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full font-bold ${
                      locationPreview.locationCategory === "di_kantor"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {locationPreview.locationCategory === "di_kantor"
                      ? "Di Kantor"
                      : locationPreview.matchedPoiName
                      ? `Dinas Luar (${locationPreview.matchedPoiName})`
                      : "Dinas Luar"}
                  </span>
                </div>

                <LeafletMap
                  centerLat={office.latitude}
                  centerLon={office.longitude}
                  officeRadiusM={office.office_radius_m}
                  officeName={office.kelurahan_name}
                  pins={mapPins}
                  heightClass="h-52"
                />
              </div>
            )}
          </div>

          {/* Langkah 2: Live Selfie Ber-Watermark (Opsional) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
            <h2 className="font-bold text-slate-800 text-sm flex items-center gap-2">
              <Camera className="w-4 h-4 text-teal-700" />
              2. Live Selfie &amp; Watermark Koordinat{" "}
              <span className="text-slate-400 text-xs font-normal">(Opsional)</span>
            </h2>

            {!cameraActive && !selfieDataUrl && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={startCamera}
                  className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Buka Kamera Live
                </button>
                {bestSample && (
                  <button
                    type="button"
                    onClick={captureFallbackTestSelfie}
                    className="px-3 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-medium cursor-pointer"
                  >
                    Foto Demo (Jika Tanpa Webcam)
                  </button>
                )}
              </div>
            )}

            {cameraError && (
              <div className="text-xs text-amber-800 bg-amber-50 p-2.5 rounded-lg border border-amber-200">
                {cameraError}
              </div>
            )}

            {cameraActive && (
              <div className="space-y-2">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full max-h-72 rounded-xl bg-black object-cover scale-x-[-1]"
                />
                <button
                  type="button"
                  onClick={takeSelfie}
                  className="w-full py-2.5 bg-teal-700 hover:bg-teal-800 text-white font-semibold rounded-xl text-sm cursor-pointer"
                >
                  Ambil Foto Selfie + Cetak Watermark
                </button>
              </div>
            )}

            {selfieDataUrl && (
              <div className="space-y-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={selfieDataUrl}
                  alt="Selfie Ber-Watermark"
                  className="w-full max-h-72 object-contain rounded-xl border border-slate-200 bg-slate-900"
                />
                <button
                  type="button"
                  onClick={startCamera}
                  className="text-xs text-teal-700 font-semibold hover:underline cursor-pointer"
                >
                  Ulangi Foto Kamera
                </button>
              </div>
            )}
          </div>

          {/* Langkah 3: Keterangan Kegiatan & Kirim */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
            <label className="block text-sm font-bold text-slate-800">
              3. Keterangan Kegiatan{" "}
              {locationPreview?.locationCategory === "dinas_luar" ? (
                <span className="text-amber-700 text-xs font-semibold">
                  (Wajib diisi min. 10 karakter karena di luar kantor)
                </span>
              ) : (
                <span className="text-slate-400 text-xs font-normal">(Opsional)</span>
              )}
            </label>
            <textarea
              rows={2}
              value={activityNote}
              onChange={(e) => setActivityNote(e.target.value)}
              placeholder="Contoh: Pendataan warga RW 04 / Rapat koordinasi di Kecamatan"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
            />

            <button
              type="button"
              onClick={handleSubmitAttendance}
              disabled={submitting}
              className="w-full py-3 bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white font-bold rounded-xl flex items-center justify-center gap-2 text-sm cursor-pointer"
            >
              {isOnline ? (
                <Send className="w-4 h-4" />
              ) : (
                <WifiOff className="w-4 h-4" />
              )}
              {submitting
                ? "Memproses Presensi..."
                : isOnline
                ? `Kirim Presensi ${checkType === "check_in" ? "Masuk" : "Pulang"}`
                : "Simpan ke Antrean Offline"}
            </button>
          </div>
        </div>
      )}

      {subTab === "riwayat" && (
        <div className="space-y-3">
          {history.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              Belum ada riwayat presensi.
            </div>
          ) : (
            history.map((item) => (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-slate-200 p-3.5 flex gap-3.5 items-start shadow-xs"
              >
                {item.photo_url ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={item.photo_url}
                    alt="Selfie"
                    className="w-20 h-20 rounded-xl object-cover border border-slate-200 shrink-0 bg-slate-100"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-xl border border-dashed border-slate-200 shrink-0 bg-slate-50 flex flex-col items-center justify-center text-[10px] text-slate-400">
                    <Camera className="w-5 h-5 mb-0.5" />
                    Tanpa foto
                  </div>
                )}
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-sm text-slate-900">
                      {item.attendance_date} •{" "}
                      {item.check_type === "check_in" ? "Masuk" : "Pulang"}{" "}
                      ({formatWibShortTime(item.captured_at)})
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        item.location_category === "di_kantor"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {item.location_category === "di_kantor" ? "Di Kantor" : "Dinas Luar"} (
                      {formatDistance(item.distance_from_office_m)})
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 truncate">
                    {item.address_text || `${item.latitude}, ${item.longitude}`}
                  </div>
                  {item.activity_note && (
                    <div className="text-xs text-slate-700 bg-slate-50 px-2.5 py-1.5 rounded-lg">
                      {item.activity_note}
                    </div>
                  )}
                  <div className="flex items-center gap-3 text-[11px] text-slate-500 pt-0.5">
                    <a
                      href={buildGoogleMapsUrl(item.latitude, item.longitude)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sky-700 font-semibold inline-flex items-center gap-1 hover:underline"
                    >
                      Buka Maps <ExternalLink className="w-3 h-3" />
                    </a>
                    {item.is_offline_sync === 1 && (
                      <span className="px-1.5 py-0.5 bg-slate-100 rounded text-slate-700">
                        Offline Sync
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {subTab === "izin" && (
        <div className="space-y-4">
          <form
            onSubmit={handleSubmitLeave}
            className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3"
          >
            <h2 className="font-bold text-slate-800 text-sm">
              Ajukan Izin / Sakit / Surat Tugas Dinas
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Kategori
                </label>
                <select
                  value={leaveCategory}
                  onChange={(e) =>
                    setLeaveCategory(
                      e.target.value as "izin" | "sakit" | "cuti" | "surat_tugas"
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                >
                  <option value="izin">Izin</option>
                  <option value="sakit">Sakit</option>
                  <option value="cuti">Cuti</option>
                  <option value="surat_tugas">Surat Tugas</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Tanggal Mulai
                </label>
                <input
                  type="date"
                  value={leaveStart}
                  onChange={(e) => setLeaveStart(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Tanggal Selesai
                </label>
                <input
                  type="date"
                  value={leaveEnd}
                  onChange={(e) => setLeaveEnd(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Keterangan / Alasan
              </label>
              <textarea
                rows={2}
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                placeholder="Tuliskan keterangan izin atau nomor surat tugas"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                required
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-semibold cursor-pointer"
            >
              Kirim Pengajuan
            </button>
          </form>

          <div className="space-y-2">
            {leaves.map((lv) => (
              <div
                key={lv.id}
                className="bg-white rounded-xl border border-slate-200 p-3 flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-bold text-slate-800 uppercase">
                    {lv.category} • {lv.start_date} s/d {lv.end_date}
                  </div>
                  <div className="text-slate-600 mt-0.5">{lv.reason}</div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full font-semibold ${
                    lv.status === "approved"
                      ? "bg-emerald-100 text-emerald-800"
                      : lv.status === "rejected"
                      ? "bg-red-100 text-red-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {lv.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
