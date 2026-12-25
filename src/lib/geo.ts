export interface GpsSample {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
}

export interface OfficeLocationConfig {
  latitude: number;
  longitude: number;
  office_radius_m: number;
}

export interface KnownLocationItem {
  id: number;
  name: string;
  category: string;
  latitude: number;
  longitude: number;
  radius_m: number;
}

export interface LocationClassification {
  distanceFromOfficeM: number;
  locationCategory: "di_kantor" | "dinas_luar";
  matchedPoiId: number | null;
  matchedPoiName: string | null;
}

/**
 * Menghitung jarak antara dua titik koordinat (derajat) dalam satuan meter
 * menggunakan rumus Haversine.
 */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/**
 * Mengklasifikasikan lokasi presensi sebagai 'di_kantor' atau 'dinas_luar'
 * berdasarkan jarak dari Kantor Kelurahan dan mencocokkan dengan POI terdekat.
 */
export function classifyLocation(params: {
  latitude: number;
  longitude: number;
  office: OfficeLocationConfig;
  knownLocations?: KnownLocationItem[];
}): LocationClassification {
  const { latitude, longitude, office, knownLocations = [] } = params;
  const distanceFromOfficeM = haversineDistanceMeters(
    latitude,
    longitude,
    office.latitude,
    office.longitude
  );

  const locationCategory =
    distanceFromOfficeM <= office.office_radius_m ? "di_kantor" : "dinas_luar";

  let matchedPoiId: number | null = null;
  let matchedPoiName: string | null = null;
  let closestPoiDistance = Infinity;

  for (const poi of knownLocations) {
    const dist = haversineDistanceMeters(
      latitude,
      longitude,
      poi.latitude,
      poi.longitude
    );
    if (dist <= poi.radius_m && dist < closestPoiDistance) {
      closestPoiDistance = dist;
      matchedPoiId = poi.id;
      matchedPoiName = poi.name;
    }
  }

  return {
    distanceFromOfficeM,
    locationCategory,
    matchedPoiId,
    matchedPoiName,
  };
}

export interface GpsEvaluationResult {
  bestSample: GpsSample;
  isAccuracyRejected: boolean;
  anomalyFlags: string[];
}

/**
 * Mengevaluasi beberapa sampel GPS untuk mendeteksi akurasi buruk maupun
 * pola mencurigakan (seperti akurasi statis/nol yang sering muncul pada Fake GPS).
 */
export function evaluateGpsSamples(
  samples: GpsSample[],
  maxGpsAccuracyM: number
): GpsEvaluationResult {
  if (samples.length === 0) {
    throw new Error("Minimal satu sampel koordinat GPS diperlukan.");
  }

  // Pilih sampel dengan akurasi terbaik (angka terkecil)
  const bestSample = [...samples].sort((a, b) => a.accuracy - b.accuracy)[0];
  const anomalyFlags: string[] = [];

  if (!Number.isFinite(bestSample.latitude) || !Number.isFinite(bestSample.longitude)) {
    throw new Error("Koordinat GPS tidak valid.");
  }

  if (Math.abs(bestSample.latitude) > 90 || Math.abs(bestSample.longitude) > 180) {
    throw new Error("Koordinat berada di luar rentang geografis.");
  }

  const isAccuracyRejected = bestSample.accuracy > maxGpsAccuracyM;
  if (isAccuracyRejected) {
    anomalyFlags.push(
      `Akurasi GPS buruk (${Math.round(bestSample.accuracy)} m > batas ${maxGpsAccuracyM} m)`
    );
  }

  // Deteksi pola mencurigakan pada multi-sample
  if (bestSample.accuracy <= 1) {
    anomalyFlags.push(`Akurasi GPS terlalu sempurna (${bestSample.accuracy} m)`);
  }

  if (samples.length >= 3) {
    const allSameLatLon = samples.every(
      (s) => s.latitude === samples[0].latitude && s.longitude === samples[0].longitude
    );
    const allSameExactAccuracy = samples.every(
      (s) => s.accuracy === samples[0].accuracy
    );
    if (allSameLatLon && allSameExactAccuracy && Number.isInteger(samples[0].accuracy)) {
      anomalyFlags.push("Koordinat & akurasi statis tanpa fluktuasi sinyal (indikasi mock/cache)");
    }
  }

  return {
    bestSample,
    isAccuracyRejected,
    anomalyFlags,
  };
}

export interface TravelCheckResult {
  distanceMeters: number;
  elapsedMinutes: number;
  speedKmh: number;
  isAnomaly: boolean;
  reason: string | null;
}

/**
 * Memeriksa kemungkinan perpindahan lokasi yang tidak masuk akal (impossible travel)
 * antara presensi sebelumnya dan presensi saat ini.
 */
export function checkImpossibleTravel(params: {
  prevLat: number;
  prevLon: number;
  prevTimeIso: string;
  currLat: number;
  currLon: number;
  currTimeIso: string;
  maxSpeedKmh?: number;
}): TravelCheckResult {
  const maxSpeedKmh = params.maxSpeedKmh ?? 120;
  const distanceMeters = haversineDistanceMeters(
    params.prevLat,
    params.prevLon,
    params.currLat,
    params.currLon
  );
  const diffMs =
    new Date(params.currTimeIso).getTime() - new Date(params.prevTimeIso).getTime();
  const elapsedMinutes = Math.max(diffMs / 60000, 0.1);
  const speedKmh = Math.round(((distanceMeters / 1000) / (elapsedMinutes / 60)) * 10) / 10;

  // Abaikan jika jarak kurang dari 500 meter (noise GPS wajar)
  const isAnomaly = distanceMeters > 500 && speedKmh > maxSpeedKmh;
  const reason = isAnomaly
    ? `Perpindahan tidak wajar: ${formatDistance(distanceMeters)} dalam ${Math.round(elapsedMinutes)} menit (~${speedKmh} km/jam)`
    : null;

  return {
    distanceMeters,
    elapsedMinutes: Math.round(elapsedMinutes * 10) / 10,
    speedKmh,
    isAnomaly,
    reason,
  };
}

export function buildGoogleMapsUrl(lat: number, lon: number): string {
  return `https://maps.google.com/?q=${lat.toFixed(6)},${lon.toFixed(6)}`;
}

export function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1000).toFixed(2)} km`;
}
