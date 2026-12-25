import { executeSql, queryOne } from "./db";

/**
 * Mengubah koordinat (lat, lon) menjadi alamat terbaca menggunakan Nominatim OSM
 * dengan cache lokal di PostgreSQL agar hemat kuota & tahan offline.
 */
export async function reverseGeocode(
  latitude: number,
  longitude: number
): Promise<string> {
  const coordKey = `${latitude.toFixed(4)},${longitude.toFixed(4)}`;

  const cached = await queryOne<{ address_text: string }>(
    "SELECT address_text FROM geocode_cache WHERE coord_key = $1",
    [coordKey]
  );

  if (cached?.address_text) {
    return cached.address_text;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);

    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&zoom=17&addressdetails=1`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "PresensiKelurahanPWA/1.0 (kelurahan-attendance-app)",
        "Accept-Language": "id",
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (res.ok) {
      const data = (await res.json()) as {
        display_name?: string;
        address?: Record<string, string>;
      };
      const addr = data.address;
      const parts = [
        addr?.road || addr?.pedestrian || addr?.hamlet,
        addr?.suburb || addr?.village || addr?.neighbourhood,
        addr?.city_district || addr?.district || addr?.county,
        addr?.city || addr?.town,
      ].filter(Boolean);

      const formatted =
        parts.length > 0
          ? parts.join(", ")
          : data.display_name || `Koordinat ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;

      await executeSql(
        `INSERT INTO geocode_cache (coord_key, address_text)
         VALUES ($1, $2)
         ON CONFLICT (coord_key) DO UPDATE SET address_text = EXCLUDED.address_text, cached_at = NOW()`,
        [coordKey, formatted]
      );

      return formatted;
    }
  } catch {
    // Fallback graceful saat offline / timeout
  }

  return `Koordinat ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}
