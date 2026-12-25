"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CloudUpload,
  LayoutDashboard,
  LogOut,
  MapPin,
  Smartphone,
  Wifi,
  WifiOff,
} from "lucide-react";
import LoginView from "./LoginView";
import EmployeeAttendancePanel, { type CurrentUser } from "./EmployeeAttendancePanel";
import AdminDashboardPanel from "./AdminDashboardPanel";
import {
  getOfflineAttendances,
  syncOfflineQueue,
} from "@/lib/offline-queue";
import type { KnownLocationItem, OfficeLocationConfig } from "@/lib/geo";

interface MeResponse {
  user: CurrentUser | null;
  office?: OfficeLocationConfig & {
    kelurahan_name: string;
    office_address: string;
    max_gps_accuracy_m: number;
    work_start_time: string;
    work_end_time: string;
  };
  knownLocations?: KnownLocationItem[];
}

export default function PresensiShell() {
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [activeView, setActiveView] = useState<"employee" | "admin">("employee");
  const [isOnline, setIsOnline] = useState(true);
  const [offlineCount, setOfflineCount] = useState(0);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const refreshOfflineCount = useCallback(async () => {
    const items = await getOfflineAttendances();
    setOfflineCount(items.length);
  }, []);

  const fetchMe = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/auth/me");
      if (res.ok) {
        const data = (await res.json()) as MeResponse;
        setMe(data);
        if (data.user && (data.user.role === "admin" || data.user.role === "lurah")) {
          setActiveView("admin");
        } else {
          setActiveView("employee");
        }
      } else {
        setMe({ user: null });
      }
    } catch {
      setMe({ user: null });
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSyncOffline = useCallback(async () => {
    const result = await syncOfflineQueue();
    await refreshOfflineCount();
    if (result.syncedCount > 0) {
      setSyncNotice(`${result.syncedCount} presensi offline berhasil disinkronkan.`);
    } else if (result.errors.length > 0) {
      setSyncNotice(`Sinkronisasi gagal: ${result.errors[0]}`);
    }
  }, [refreshOfflineCount]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      setIsOnline(navigator.onLine);
      void fetchMe();
      void refreshOfflineCount();
    }, 0);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    const onOnline = () => {
      setIsOnline(true);
      void handleSyncOffline();
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [fetchMe, refreshOfflineCount, handleSyncOffline]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setMe({ user: null });
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Memuat aplikasi Presensi Kelurahan...
      </div>
    );
  }

  if (!me?.user || !me.office) {
    return <LoginView onSuccess={fetchMe} />;
  }

  const isAdmin = me.user.role === "admin" || me.user.role === "lurah";

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Top Navbar */}
      <header className="no-print sticky top-0 z-30 bg-teal-800 text-white shadow-sm">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-white/15 rounded-xl">
              <MapPin className="w-5 h-5 text-teal-100" />
            </div>
            <div>
              <div className="font-bold text-sm leading-tight">
                {me.office.kelurahan_name}
              </div>
              <div className="text-[11px] text-teal-100">
                {me.user.fullName} • {me.user.jabatan}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Status Online/Offline & Antrean */}
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 ${
                isOnline
                  ? "bg-emerald-500/20 text-emerald-100"
                  : "bg-amber-500/30 text-amber-100"
              }`}
            >
              {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              {isOnline ? "Online" : "Offline"}
            </span>

            {offlineCount > 0 && (
              <button
                onClick={handleSyncOffline}
                className="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-full text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <CloudUpload className="w-3 h-3" />
                Sinkron ({offlineCount})
              </button>
            )}

            {isAdmin && (
              <div className="flex bg-teal-900/60 p-0.5 rounded-xl">
                <button
                  onClick={() => setActiveView("employee")}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                    activeView === "employee"
                      ? "bg-white text-teal-900"
                      : "text-teal-100 hover:text-white"
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  Mode Presensi
                </button>
                <button
                  onClick={() => setActiveView("admin")}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                    activeView === "admin"
                      ? "bg-white text-teal-900"
                      : "text-teal-100 hover:text-white"
                  }`}
                >
                  <LayoutDashboard className="w-3.5 h-3.5" />
                  Dashboard Admin
                </button>
              </div>
            )}

            <button
              onClick={handleLogout}
              className="p-2 hover:bg-white/15 rounded-xl text-teal-100 hover:text-white cursor-pointer"
              title="Keluar"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {syncNotice && (
        <div className="no-print bg-sky-50 border-b border-sky-200 px-4 py-2 text-xs text-sky-900 flex justify-between items-center">
          <span>{syncNotice}</span>
          <button
            onClick={() => setSyncNotice(null)}
            className="font-semibold underline cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      <main className="flex-1">
        {activeView === "admin" && isAdmin ? (
          <AdminDashboardPanel onOfficeUpdated={fetchMe} />
        ) : (
          <EmployeeAttendancePanel
            user={me.user}
            office={me.office}
            knownLocations={me.knownLocations || []}
            isOnline={isOnline}
            onOfflineQueueChanged={refreshOfflineCount}
          />
        )}
      </main>
    </div>
  );
}
