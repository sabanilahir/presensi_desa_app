const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Mengembalikan tanggal lokal Indonesia Barat (WIB / UTC+7) dalam format YYYY-MM-DD.
 */
export function getWibDateString(date: Date = new Date()): string {
  const wib = new Date(date.getTime() + WIB_OFFSET_MS);
  return wib.toISOString().slice(0, 10);
}

/**
 * Mengembalikan jam lokal WIB dalam format HH:mm:ss.
 */
export function getWibTimeString(date: Date = new Date()): string {
  const wib = new Date(date.getTime() + WIB_OFFSET_MS);
  return wib.toISOString().slice(11, 19);
}

/**
 * Mengembalikan label jam terbaca, misal "07:28 WIB".
 */
export function formatWibShortTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "-";
  return `${getWibTimeString(date).slice(0, 5)} WIB`;
}

function timeStringToMinutes(timeStr: string): number {
  const [h = "0", m = "0"] = timeStr.split(":");
  return Number(h) * 60 + Number(m);
}

export interface PunctualityResult {
  punctualityStatus: "tepat_waktu" | "terlambat" | "pulang_cepat" | "normal";
  lateMinutes: number;
}

/**
 * Mengevaluasi status ketepatan waktu check-in / check-out berdasarkan jam kerja kelurahan.
 */
export function evaluatePunctuality(params: {
  checkType: "check_in" | "check_out";
  timestamp: Date;
  workStartTime: string; // HH:mm:ss
  workEndTime: string; // HH:mm:ss
  lateToleranceMin: number;
}): PunctualityResult {
  const wibTime = getWibTimeString(params.timestamp);
  const currentMin = timeStringToMinutes(wibTime);

  if (params.checkType === "check_in") {
    const startMin = timeStringToMinutes(params.workStartTime);
    const deadlineMin = startMin + params.lateToleranceMin;
    if (currentMin > deadlineMin) {
      return {
        punctualityStatus: "terlambat",
        lateMinutes: currentMin - startMin,
      };
    }
    return {
      punctualityStatus: "tepat_waktu",
      lateMinutes: 0,
    };
  }

  // check_out
  const endMin = timeStringToMinutes(params.workEndTime);
  if (currentMin < endMin) {
    return {
      punctualityStatus: "pulang_cepat",
      lateMinutes: 0,
    };
  }
  return {
    punctualityStatus: "normal",
    lateMinutes: 0,
  };
}
