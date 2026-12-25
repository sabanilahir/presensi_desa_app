"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Map as MapIcon,
  Printer,
  Settings,
  Smartphone,
  Users,
  X,
  AlertTriangle,
  Plus,
  Trash2,
} from "lucide-react";
import LeafletMap, { type MapPin } from "./LeafletMap";
import type { ReportRowItem } from "@/lib/reports";

interface LiveMapData {
  date: string;
  office: {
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
  knownLocations: Array<{
    id: number;
    name: string;
    category: string;
    latitude: number;
    longitude: number;
    radius_m: number;
  }>;
  stats: {
    totalPerangkat: number;
    hadirHariIni: number;
    diKantor: number;
    dinasLuar: number;
    terlambat: number;
    flagged: number;
    pendingLeaves: number;
    pendingDeviceResets: number;
  };
  pins: ReportRowItem[];
}

interface AdminUser {
  id: string;
  nip_nik: string;
  full_name: string;
  jabatan: string;
  phone: string | null;
  role: string;
  device_label: string | null;
  is_active: number;
}

interface DeviceResetItem {
  id: string;
  nip_nik: string;
  full_name: string;
  jabatan: string;
  old_device_label: string | null;
  new_device_label: string;
  reason: string;
  status: string;
  created_at: string;
}

interface LeaveAdminItem {
  id: string;
  full_name: string;
  jabatan: string;
  start_date: string;
  end_date: string;
  category: string;
  reason: string;
  status: string;
}

export default function AdminDashboardPanel({
  onOfficeUpdated,
}: {
  onOfficeUpdated: () => void;
}) {
  const [tab, setTab] = useState<"map" | "reports" | "approvals" | "users" | "settings">(
    "map"
  );
  const [mapDate, setMapDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [liveData, setLiveData] = useState<LiveMapData | null>(null);

  // Reports filter
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [filterUserId, setFilterUserId] = useState("all");
  const [filterCategory, setFilterCategory] = useState("all");
  const [reportRows, setReportRows] = useState<ReportRowItem[]>([]);

  // Approvals & Users
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [deviceResets, setDeviceResets] = useState<DeviceResetItem[]>([]);
  const [leaves, setLeaves] = useState<LeaveAdminItem[]>([]);

  // New user form
  const [newNip, setNewNip] = useState("");
  const [newName, setNewName] = useState("");
  const [newJabatan, setNewJabatan] = useState("");
  const [newPhone, setNewPhone] = useState("");

  // Settings & storage maintenance state
  const [officeForm, setOfficeForm] = useState<LiveMapData["office"] | null>(null);
  const [storageStats, setStorageStats] = useState<{
    totalRecords: number;
    totalUploadedPhotos: number;
    eligible30d: number;
    eligible60d: number;
    eligible90d: number;
  } | null>(null);
  const [retentionDays, setRetentionDays] = useState(60);
  const [cleaningStorage, setCleaningStorage] = useState(false);
  const [poiName, setPoiName] = useState("");
  const [poiCategory, setPoiCategory] = useState("kecamatan");
  const [poiLat, setPoiLat] = useState("");
  const [poiLon, setPoiLon] = useState("");
  const [poiRadius, setPoiRadius] = useState("100");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadLiveMap = useCallback(async () => {
    const res = await fetch(`/api/admin/live-map?date=${mapDate}`);
    if (res.ok) {
      const data = (await res.json()) as LiveMapData;
      setLiveData(data);
      if (!officeForm && data.office) {
        setOfficeForm(data.office);
      }
    }
  }, [mapDate, officeForm]);

  const loadReports = useCallback(async () => {
    const qs = new URLSearchParams({
      startDate,
      endDate,
      userId: filterUserId,
      category: filterCategory,
    });
    const res = await fetch(`/api/admin/reports?${qs.toString()}`);
    if (res.ok) {
      const data = (await res.json()) as { rows: ReportRowItem[] };
      setReportRows(data.rows || []);
    }
  }, [startDate, endDate, filterUserId, filterCategory]);

  const loadUsersAndApprovals = useCallback(async () => {
    const [uRes, dRes, lRes, sRes] = await Promise.all([
      fetch("/api/admin/users"),
      fetch("/api/admin/device-resets"),
      fetch("/api/leaves"),
      fetch("/api/admin/storage-cleanup"),
    ]);
    if (uRes.ok) {
      const d = (await uRes.json()) as { users: AdminUser[] };
      setUsers(d.users || []);
    }
    if (dRes.ok) {
      const d = (await dRes.json()) as { requests: DeviceResetItem[] };
      setDeviceResets(d.requests || []);
    }
    if (lRes.ok) {
      const d = (await lRes.json()) as { leaves: LeaveAdminItem[] };
      setLeaves(d.leaves || []);
    }
    if (sRes.ok) {
      const d = (await sRes.json()) as {
        totalRecords: number;
        totalUploadedPhotos: number;
        eligible30d: number;
        eligible60d: number;
        eligible90d: number;
      };
      setStorageStats(d);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      void loadLiveMap();
      void loadUsersAndApprovals();
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [loadLiveMap, loadUsersAndApprovals]);

  useEffect(() => {
    if (tab !== "reports") return;
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      void loadReports();
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [tab, loadReports]);

  const leafletPins = useMemo<MapPin[]>(() => {
    if (!liveData) return [];
    return liveData.pins.map((p) => ({
      id: p.id,
      label: `${p.full_name} (${p.check_type === "check_in" ? "Masuk" : "Pulang"})`,
      subLabel: p.jabatan,
      latitude: p.latitude,
      longitude: p.longitude,
      color:
        p.needs_review === 1
          ? "red"
          : p.location_category === "di_kantor"
          ? "teal"
          : "amber",
      photoUrl: p.photo_url || undefined,
      timeText: p.time_wib,
      distanceText: p.distance_label,
      addressText: p.address_text || undefined,
      noteText: p.activity_note || undefined,
      mapsUrl: p.maps_url,
    }));
  }, [liveData]);

  async function handleVerifyAttendance(
    id: string,
    verificationStatus: "valid" | "flagged" | "rejected"
  ) {
    await fetch("/api/admin/reports", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, verificationStatus }),
    });
    await Promise.all([loadReports(), loadLiveMap()]);
  }

  async function handleDeviceResetDecision(id: string, decision: "approved" | "rejected") {
    await fetch("/api/admin/device-resets", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, decision }),
    });
    await Promise.all([loadUsersAndApprovals(), loadLiveMap()]);
  }

  async function handleLeaveDecision(id: string, status: "approved" | "rejected") {
    await fetch("/api/admin/leaves", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    await Promise.all([loadUsersAndApprovals(), loadLiveMap()]);
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nipNik: newNip,
        fullName: newName,
        jabatan: newJabatan,
        phone: newPhone,
      }),
    });
    if (res.ok) {
      setNewNip("");
      setNewName("");
      setNewJabatan("");
      setNewPhone("");
      setStatusMessage("Perangkat desa berhasil ditambahkan (kata sandi awal: kelurahan123).");
      await loadUsersAndApprovals();
    }
  }

  async function handleUserAction(userId: string, action: "reset_device" | "toggle_active") {
    await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, action }),
    });
    await loadUsersAndApprovals();
  }

  async function handleSaveOfficeSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!officeForm) return;
    const res = await fetch("/api/admin/office-settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(officeForm),
    });
    if (res.ok) {
      setStatusMessage("Pengaturan kantor & titik koordinat berhasil disimpan.");
      await loadLiveMap();
      onOfficeUpdated();
    }
  }

  async function handleAddPoi(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/office-settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: poiName,
        category: poiCategory,
        latitude: Number(poiLat),
        longitude: Number(poiLon),
        radius_m: Number(poiRadius),
      }),
    });
    if (res.ok) {
      setPoiName("");
      setPoiLat("");
      setPoiLon("");
      await loadLiveMap();
      onOfficeUpdated();
    }
  }

  async function handleDeletePoi(id: number) {
    await fetch(`/api/admin/office-settings?id=${id}`, { method: "DELETE" });
    await loadLiveMap();
    onOfficeUpdated();
  }

  async function handleStorageCleanup() {
    setCleaningStorage(true);
    try {
      const res = await fetch("/api/admin/storage-cleanup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ retentionDays }),
      });
      if (res.ok) {
        const data = (await res.json()) as { cleanedCount: number; cutoffDate: string };
        setStatusMessage(
          `Pembersihan selesai: ${data.cleanedCount} foto selfie (<= ${data.cutoffDate}) dihapus dari storage. Data koordinat & laporan tetap tersimpan.`
        );
        await Promise.all([loadUsersAndApprovals(), loadReports(), loadLiveMap()]);
      }
    } finally {
      setCleaningStorage(false);
    }
  }

  const exportQuery = new URLSearchParams({
    startDate,
    endDate,
    userId: filterUserId,
    category: filterCategory,
  }).toString();

  return (
    <div className="max-w-6xl mx-auto px-4 py-5 space-y-5">
      {/* Admin Sub-Navigation */}
      <div className="no-print flex flex-wrap gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-xs">
        {[
          { id: "map", label: "Peta Sebaran Harian", icon: MapIcon },
          { id: "reports", label: "Laporan & Export", icon: FileSpreadsheet },
          {
            id: "approvals",
            label: `Persetujuan (${
              (liveData?.stats.pendingLeaves || 0) +
              (liveData?.stats.pendingDeviceResets || 0)
            })`,
            icon: Smartphone,
          },
          { id: "users", label: "Perangkat Desa", icon: Users },
          { id: "settings", label: "Kantor & Radius", icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id as typeof tab)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                tab === item.id
                  ? "bg-teal-700 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {statusMessage && (
        <div className="no-print p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex justify-between items-center">
          <span>{statusMessage}</span>
          <button
            onClick={() => setStatusMessage(null)}
            className="text-emerald-700 font-bold cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* TAB 1: LIVE MAP */}
      {tab === "map" && liveData && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              {
                label: "Hadir Hari Ini",
                val: `${liveData.stats.hadirHariIni}/${liveData.stats.totalPerangkat}`,
                cls: "text-slate-900",
              },
              { label: "Di Kantor", val: liveData.stats.diKantor, cls: "text-teal-700" },
              { label: "Dinas Luar", val: liveData.stats.dinasLuar, cls: "text-amber-600" },
              { label: "Terlambat", val: liveData.stats.terlambat, cls: "text-orange-600" },
              { label: "Flag Anomali", val: liveData.stats.flagged, cls: "text-red-600" },
              {
                label: "Butuh Persetujuan",
                val:
                  liveData.stats.pendingLeaves + liveData.stats.pendingDeviceResets,
                cls: "text-sky-700",
              },
            ].map((s) => (
              <div
                key={s.label}
                className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs"
              >
                <div className="text-[11px] font-medium text-slate-500">{s.label}</div>
                <div className={`text-2xl font-bold mt-1 ${s.cls}`}>{s.val}</div>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-slate-800 text-sm">
                  Peta Sebaran Koordinat Perangkat ({liveData.office.kelurahan_name})
                </h2>
                <p className="text-xs text-slate-500">
                  Hijau: Di Kantor • Kuning: Dinas Luar • Merah: Anomali/Perlu Verifikasi.
                  Klik pin untuk melihat selfie &amp; jarak.
                </p>
              </div>
              <input
                type="date"
                value={mapDate}
                onChange={(e) => setMapDate(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-medium"
              />
            </div>

            <LeafletMap
              centerLat={liveData.office.latitude}
              centerLon={liveData.office.longitude}
              officeRadiusM={liveData.office.office_radius_m}
              officeName={liveData.office.kelurahan_name}
              pins={leafletPins}
              heightClass="h-[420px]"
            />
          </div>
        </div>
      )}

      {/* TAB 2: REPORTS & EXPORT */}
      {tab === "reports" && (
        <div className="space-y-4">
          <div className="no-print bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-end gap-3 justify-between">
            <div className="flex flex-wrap gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Dari Tanggal
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Sampai Tanggal
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Perangkat
                </label>
                <select
                  value={filterUserId}
                  onChange={(e) => setFilterUserId(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                >
                  <option value="all">Semua Perangkat</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Kategori Lokasi
                </label>
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                >
                  <option value="all">Semua Lokasi</option>
                  <option value="di_kantor">Di Kantor</option>
                  <option value="dinas_luar">Dinas Luar</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <a
                href={`/api/admin/reports/export?format=xlsx&${exportQuery}`}
                className="px-3.5 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export Excel (.xlsx)
              </a>
              <a
                href={`/api/admin/reports/export?format=csv&${exportQuery}`}
                className="px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak PDF
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-x-auto">
            <div className="p-4 border-b border-slate-100">
              <h3 className="font-bold text-slate-800 text-sm">
                Laporan Presensi Berbasis Koordinat ({reportRows.length} catatan)
              </h3>
              <p className="text-xs text-slate-500">
                Periode {startDate} s/d {endDate} • {liveData?.office.kelurahan_name}
              </p>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="px-3 py-2.5">Tanggal &amp; Jam</th>
                  <th className="px-3 py-2.5">Perangkat</th>
                  <th className="px-3 py-2.5">Lokasi &amp; Jarak</th>
                  <th className="px-3 py-2.5">Alamat &amp; Kegiatan</th>
                  <th className="px-3 py-2.5">Koordinat &amp; Bukti</th>
                  <th className="px-3 py-2.5">Audit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reportRows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="font-semibold text-slate-800">{r.attendance_date}</div>
                      <div className="font-mono text-slate-600">
                        {r.check_type === "check_in" ? "Masuk" : "Pulang"} • {r.time_wib}
                      </div>
                      <span
                        className={`inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          r.punctuality_status === "terlambat"
                            ? "bg-orange-100 text-orange-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {r.punctuality_status === "terlambat"
                          ? `Terlambat ${r.late_minutes}m`
                          : r.punctuality_status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-900">{r.full_name}</div>
                      <div className="text-slate-500">{r.jabatan}</div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          r.location_category === "di_kantor"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {r.location_category === "di_kantor" ? "Di Kantor" : "Dinas Luar"}
                      </span>
                      <div className="text-slate-600 mt-1 font-mono">
                        Jarak: {r.distance_label}
                      </div>
                      {r.poi_name && (
                        <div className="text-[11px] text-teal-700 font-medium">
                          {r.poi_name}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 max-w-xs">
                      <div className="text-slate-700">{r.address_text || "-"}</div>
                      {r.activity_note && (
                        <div className="text-slate-500 mt-0.5 italic">
                          &ldquo;{r.activity_note}&rdquo;
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        {r.photo_url ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={r.photo_url}
                            alt="Selfie"
                            className="w-10 h-10 rounded-lg object-cover border border-slate-200"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-lg border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-[9px] text-slate-400 text-center leading-tight">
                            Tanpa foto
                          </div>
                        )}
                        <div>
                          <div className="font-mono text-[11px] text-slate-600">
                            {r.latitude.toFixed(5)}, {r.longitude.toFixed(5)}
                          </div>
                          <a
                            href={r.maps_url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sky-700 font-semibold inline-flex items-center gap-1 hover:underline"
                          >
                            Google Maps <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      {r.needs_review === 1 && (
                        <div className="text-[11px] text-red-700 font-semibold flex items-center gap-1 mb-1">
                          <AlertTriangle className="w-3 h-3" />
                          {r.anomaly_reason || "Flagged"}
                        </div>
                      )}
                      {r.is_offline_sync === 1 && (
                        <div className="text-[10px] text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded inline-block mb-1">
                          Offline Sync
                        </div>
                      )}
                      <div className="no-print flex gap-1">
                        <button
                          onClick={() => handleVerifyAttendance(r.id, "valid")}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                            r.verification_status === "valid"
                              ? "bg-emerald-600 text-white"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          Valid
                        </button>
                        <button
                          onClick={() => handleVerifyAttendance(r.id, "rejected")}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                            r.verification_status === "rejected"
                              ? "bg-red-600 text-white"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          Tolak
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: APPROVALS (DEVICE RESET & LEAVES) */}
      {tab === "approvals" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
            <h3 className="font-bold text-slate-800 text-sm">
              Permintaan Reset Perangkat (Ganti HP)
            </h3>
            {deviceResets.length === 0 ? (
              <p className="text-xs text-slate-500">Belum ada permintaan reset perangkat.</p>
            ) : (
              deviceResets.map((req) => (
                <div
                  key={req.id}
                  className="p-3 rounded-xl border border-slate-200 space-y-1.5 text-xs"
                >
                  <div className="flex justify-between font-bold text-slate-800">
                    <span>
                      {req.full_name} ({req.jabatan})
                    </span>
                    <span className="uppercase text-amber-700">{req.status}</span>
                  </div>
                  <div className="text-slate-600">
                    Perangkat Baru: <b>{req.new_device_label}</b>
                  </div>
                  <div className="text-slate-500">Alasan: {req.reason}</div>
                  {req.status === "pending" && (
                    <div className="flex gap-2 pt-1">
                      <button
                        onClick={() => handleDeviceResetDecision(req.id, "approved")}
                        className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3 h-3" /> Setujui
                      </button>
                      <button
                        onClick={() => handleDeviceResetDecision(req.id, "rejected")}
                        className="px-2.5 py-1 bg-red-600 text-white rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3 h-3" /> Tolak
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
            <h3 className="font-bold text-slate-800 text-sm">
              Pengajuan Izin / Sakit / Surat Tugas
            </h3>
            {leaves.length === 0 ? (
              <p className="text-xs text-slate-500">Belum ada pengajuan izin.</p>
            ) : (
              leaves.map((lv) => (
                <div
                  key={lv.id}
                  className="p-3 rounded-xl border border-slate-200 space-y-1.5 text-xs"
                >
                  <div className="flex justify-between font-bold text-slate-800">
                    <span>
                      {lv.full_name} • {lv.category.toUpperCase()}
                    </span>
                    <span className="uppercase text-sky-700">{lv.status}</span>
                  </div>
                  <div className="text-slate-600">
                    {lv.start_date} s/d {lv.end_date}
                  </div>
                  <div className="text-slate-500">{lv.reason}</div>
                  {lv.status === "pending" && (
                    <div className="flex gap-2 pt-1">
                      <button
                        onClick={() => handleLeaveDecision(lv.id, "approved")}
                        className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3 h-3" /> Setujui
                      </button>
                      <button
                        onClick={() => handleLeaveDecision(lv.id, "rejected")}
                        className="px-2.5 py-1 bg-red-600 text-white rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3 h-3" /> Tolak
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: USERS */}
      {tab === "users" && (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateUser}
            className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end"
          >
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                NIP / NIK
              </label>
              <input
                value={newNip}
                onChange={(e) => setNewNip(e.target.value)}
                required
                className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Nama Lengkap
              </label>
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
                className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Jabatan
              </label>
              <input
                value={newJabatan}
                onChange={(e) => setNewJabatan(e.target.value)}
                required
                className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                No. HP
              </label>
              <input
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <button
              type="submit"
              className="px-3.5 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Staf
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="px-3 py-2.5">NIP / NIK</th>
                  <th className="px-3 py-2.5">Nama &amp; Jabatan</th>
                  <th className="px-3 py-2.5">Perangkat Terikat</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-3 py-2.5 font-mono">{u.nip_nik}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-800">{u.full_name}</div>
                      <div className="text-slate-500">
                        {u.jabatan} ({u.role})
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {u.device_label || "Belum terikat"}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          u.is_active
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {u.is_active ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 flex gap-2">
                      <button
                        onClick={() => handleUserAction(u.id, "reset_device")}
                        className="px-2 py-1 border border-slate-200 rounded-lg hover:bg-slate-50 font-medium cursor-pointer"
                      >
                        Lepas HP
                      </button>
                      <button
                        onClick={() => handleUserAction(u.id, "toggle_active")}
                        className="px-2 py-1 border border-slate-200 rounded-lg hover:bg-slate-50 font-medium cursor-pointer"
                      >
                        {u.is_active ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: OFFICE SETTINGS & POI */}
      {tab === "settings" && officeForm && liveData && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form
            onSubmit={handleSaveOfficeSettings}
            className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3 text-xs"
          >
            <h3 className="font-bold text-slate-800 text-sm">
              Titik Koordinat Kantor Kelurahan &amp; Jam Kerja
            </h3>
            <p className="text-slate-500">
              Klik peta di sebelah kanan untuk memperbarui titik koordinat Kantor Kelurahan
              secara cepat.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="col-span-2">
                <label className="font-semibold text-slate-600 block mb-1">
                  Nama Kelurahan
                </label>
                <input
                  value={officeForm.kelurahan_name}
                  onChange={(e) =>
                    setOfficeForm({ ...officeForm, kelurahan_name: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="col-span-2">
                <label className="font-semibold text-slate-600 block mb-1">Alamat</label>
                <input
                  value={officeForm.office_address}
                  onChange={(e) =>
                    setOfficeForm({ ...officeForm, office_address: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Latitude</label>
                <input
                  type="number"
                  step="any"
                  value={officeForm.latitude}
                  onChange={(e) =>
                    setOfficeForm({ ...officeForm, latitude: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Longitude</label>
                <input
                  type="number"
                  step="any"
                  value={officeForm.longitude}
                  onChange={(e) =>
                    setOfficeForm({ ...officeForm, longitude: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">
                  Radius Kantor (meter)
                </label>
                <input
                  type="number"
                  value={officeForm.office_radius_m}
                  onChange={(e) =>
                    setOfficeForm({
                      ...officeForm,
                      office_radius_m: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">
                  Maks Akurasi GPS (m)
                </label>
                <input
                  type="number"
                  value={officeForm.max_gps_accuracy_m}
                  onChange={(e) =>
                    setOfficeForm({
                      ...officeForm,
                      max_gps_accuracy_m: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">
                  Jam Masuk
                </label>
                <input
                  value={officeForm.work_start_time}
                  onChange={(e) =>
                    setOfficeForm({ ...officeForm, work_start_time: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">
                  Jam Pulang
                </label>
                <input
                  value={officeForm.work_end_time}
                  onChange={(e) =>
                    setOfficeForm({ ...officeForm, work_end_time: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                />
              </div>
            </div>
            <button
              type="submit"
              className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl font-semibold cursor-pointer"
            >
              Simpan Pengaturan Kantor
            </button>
          </form>

          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2">
              <div className="text-xs font-bold text-slate-700">
                Pilih Titik Kantor pada Peta
              </div>
              <LeafletMap
                centerLat={officeForm.latitude}
                centerLon={officeForm.longitude}
                officeRadiusM={officeForm.office_radius_m}
                officeName={officeForm.kelurahan_name}
                heightClass="h-56"
                onSelectCoordinate={(lat, lon) =>
                  setOfficeForm({ ...officeForm, latitude: lat, longitude: lon })
                }
              />
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3 text-xs">
              <h3 className="font-bold text-slate-800 text-sm">
                Titik Lokasi Dinas / POI Resmi
              </h3>
              <form onSubmit={handleAddPoi} className="grid grid-cols-2 gap-2">
                <input
                  value={poiName}
                  onChange={(e) => setPoiName(e.target.value)}
                  placeholder="Nama Lokasi (mis: Balai RW 01)"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300"
                  required
                />
                <select
                  value={poiCategory}
                  onChange={(e) => setPoiCategory(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300"
                >
                  <option value="kecamatan">Kecamatan</option>
                  <option value="balai_rw">Balai RW / Dusun</option>
                  <option value="posko">Posko / Puskesmas</option>
                  <option value="lainnya">Lainnya</option>
                </select>
                <input
                  value={poiLat}
                  onChange={(e) => setPoiLat(e.target.value)}
                  placeholder="Latitude"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono"
                  required
                />
                <input
                  value={poiLon}
                  onChange={(e) => setPoiLon(e.target.value)}
                  placeholder="Longitude"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono"
                  required
                />
                <input
                  value={poiRadius}
                  onChange={(e) => setPoiRadius(e.target.value)}
                  placeholder="Radius (m)"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-slate-900 text-white rounded-lg font-semibold cursor-pointer"
                >
                  Tambah POI
                </button>
              </form>

              <div className="divide-y divide-slate-100">
                {liveData.knownLocations.map((poi) => (
                  <div
                    key={poi.id}
                    className="py-2 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-semibold text-slate-800">{poi.name}</div>
                      <div className="text-slate-500 font-mono">
                        {poi.latitude.toFixed(5)}, {poi.longitude.toFixed(5)} (r={poi.radius_m}m)
                      </div>
                    </div>
                    <button
                      onClick={() => handleDeletePoi(poi.id)}
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3 text-xs">
              <h3 className="font-bold text-slate-800 text-sm">
                Pemeliharaan Storage Foto Selfie
              </h3>
              <p className="text-slate-500">
                Foto otomatis dikompres ke WebP 480px (~25 KB). Anda dapat menghapus foto
                lama agar kuota hosting tetap lega—data koordinat, alamat, &amp; laporan
                tetap tersimpan.
              </p>
              {storageStats && (
                <div className="grid grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                  <div>
                    <div className="text-slate-500">Foto Selfie Tersimpan</div>
                    <div className="font-bold text-slate-900 text-sm">
                      {storageStats.totalUploadedPhotos} file
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Total Catatan Presensi</div>
                    <div className="font-bold text-slate-900 text-sm">
                      {storageStats.totalRecords} baris
                    </div>
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(Number(e.target.value))}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                >
                  <option value={30}>
                    Foto &gt; 30 hari ({storageStats?.eligible30d ?? 0} file)
                  </option>
                  <option value={60}>
                    Foto &gt; 60 hari ({storageStats?.eligible60d ?? 0} file)
                  </option>
                  <option value={90}>
                    Foto &gt; 90 hari ({storageStats?.eligible90d ?? 0} file)
                  </option>
                </select>
                <button
                  type="button"
                  onClick={handleStorageCleanup}
                  disabled={cleaningStorage}
                  className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white rounded-xl font-semibold cursor-pointer"
                >
                  {cleaningStorage ? "Membersihkan..." : "Bersihkan Foto Lama"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
