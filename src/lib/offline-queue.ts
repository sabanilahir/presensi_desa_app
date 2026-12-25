"use client";

import type { GpsSample } from "./geo";

export interface OfflineAttendanceItem {
  id: string;
  checkType: "check_in" | "check_out";
  samples: GpsSample[];
  activityNote: string;
  photoDataUrl?: string | null;
  deviceToken: string;
  capturedAtIso: string;
  previewLabel: string;
}

const DB_NAME = "presensi-kelurahan-offline";
const STORE_NAME = "pending_attendances";

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function enqueueOfflineAttendance(
  item: OfflineAttendanceItem
): Promise<void> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineAttendances(): Promise<OfflineAttendanceItem[]> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return [];
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((req.result as OfflineAttendanceItem[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function removeOfflineAttendance(id: string): Promise<void> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function syncOfflineQueue(): Promise<{
  syncedCount: number;
  failedCount: number;
  errors: string[];
}> {
  const items = await getOfflineAttendances();
  let syncedCount = 0;
  let failedCount = 0;
  const errors: string[] = [];

  for (const item of items) {
    try {
      const res = await fetch("/api/attendance/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkType: item.checkType,
          samples: item.samples,
          activityNote: item.activityNote,
          photoDataUrl: item.photoDataUrl,
          deviceToken: item.deviceToken,
          capturedAtIso: item.capturedAtIso,
        }),
      });

      if (res.ok || res.status === 409) {
        await removeOfflineAttendance(item.id);
        if (res.ok) syncedCount++;
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        failedCount++;
        errors.push(data.error || `Gagal sinkronisasi (${res.status})`);
      }
    } catch {
      failedCount++;
      errors.push("Koneksi jaringan masih belum tersedia.");
      break;
    }
  }

  return { syncedCount, failedCount, errors };
}
