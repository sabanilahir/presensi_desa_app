"use client";

import { useState } from "react";
import { MapPin, ShieldCheck, Smartphone, AlertTriangle, LogIn } from "lucide-react";
import { getDeviceLabel, getOrCreateDeviceToken } from "@/lib/client-device";

interface LoginViewProps {
  onSuccess: () => void;
}

export default function LoginView({ onSuccess }: LoginViewProps) {
  const [nipNik, setNipNik] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [deviceMismatchInfo, setDeviceMismatchInfo] = useState<string | null>(null);
  const [resetReason, setResetReason] = useState("");
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setDeviceMismatchInfo(null);
    setResetMessage(null);

    try {
      const deviceToken = getOrCreateDeviceToken();
      const deviceLabel = getDeviceLabel();

      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nipNik, password, deviceToken, deviceLabel }),
      });

      const data = (await res.json()) as {
        error?: string;
        deviceMismatch?: boolean;
        registeredDevice?: string;
      };

      if (!res.ok) {
        if (data.deviceMismatch) {
          setDeviceMismatchInfo(data.registeredDevice || "HP Terdaftar");
        }
        setError(data.error || "Gagal login.");
        return;
      }

      onSuccess();
    } catch {
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }

  async function handleDeviceResetRequest(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/device-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nipNik,
          password,
          deviceToken: getOrCreateDeviceToken(),
          deviceLabel: getDeviceLabel(),
          reason: resetReason,
        }),
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setError(data.error || "Gagal mengirim permintaan reset.");
      } else {
        setResetMessage(data.message || "Permintaan reset dikirim.");
        setDeviceMismatchInfo(null);
      }
    } catch {
      setError("Gagal menghubungi server.");
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(nip: string) {
    setNipNik(nip);
    setPassword("kelurahan123");
    setError(null);
    setDeviceMismatchInfo(null);
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-teal-900 via-teal-800 to-slate-900">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden border border-teal-700/20">
        <div className="bg-teal-700 px-6 py-6 text-white">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-white/15 rounded-xl">
              <MapPin className="w-7 h-7 text-teal-100" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">
                Presensi Kelurahan
              </h1>
              <p className="text-xs text-teal-100">
                Sistem Kehadiran Fleksibel Berbasis Koordinat &amp; Audit Peta
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleLogin} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex gap-2 items-start">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {resetMessage && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
              {resetMessage}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1">
              NIP / NIK Perangkat
            </label>
            <input
              type="text"
              value={nipNik}
              onChange={(e) => setNipNik(e.target.value)}
              placeholder="Contoh: 199003152015021002"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600 text-sm"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1">
              Kata Sandi
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan kata sandi"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600 text-sm"
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors text-sm cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            {loading ? "Memverifikasi Perangkat..." : "Masuk Aplikasi"}
          </button>

          {deviceMismatchInfo && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5">
              <div className="flex items-center gap-2 text-amber-900 font-semibold text-xs">
                <Smartphone className="w-4 h-4" />
                Ajukan Reset Perangkat (Ganti HP)
              </div>
              <p className="text-xs text-amber-800">
                Terdaftar sebelumnya di: <b>{deviceMismatchInfo}</b>
              </p>
              <textarea
                value={resetReason}
                onChange={(e) => setResetReason(e.target.value)}
                placeholder="Alasan ganti HP (misal: HP lama rusak / ganti perangkat baru)"
                rows={2}
                className="w-full px-3 py-2 text-xs rounded-lg border border-amber-300 bg-white"
              />
              <button
                type="button"
                onClick={handleDeviceResetRequest}
                disabled={loading || resetReason.trim().length < 5}
                className="w-full py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Kirim Permintaan Reset ke Admin
              </button>
            </div>
          )}

          <div className="pt-3 border-t border-slate-100">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 mb-2">
              <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
              Akun Demo Siap Uji (Password: <code className="text-slate-700">kelurahan123</code>)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => fillDemo("198501012010011001")}
                className="px-2.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-left cursor-pointer"
              >
                <div className="text-xs font-semibold text-slate-800">Lurah / Admin</div>
                <div className="text-[11px] text-slate-500 font-mono">19850101...1001</div>
              </button>
              <button
                type="button"
                onClick={() => fillDemo("199003152015021002")}
                className="px-2.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-left cursor-pointer"
              >
                <div className="text-xs font-semibold text-slate-800">Sekretaris Desa</div>
                <div className="text-[11px] text-slate-500 font-mono">19900315...1002</div>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
