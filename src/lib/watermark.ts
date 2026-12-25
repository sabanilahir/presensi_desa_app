"use client";

export interface WatermarkMetadata {
  fullName: string;
  jabatan: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  locationLabel: string;
  capturedAt: Date;
}

/**
 * Mengambil frame kamera video, memperkecil ke lebar 480px, membubuhkan
 * watermark permanen, dan mengompres ke WebP (~20-35 KB) agar hemat storage.
 */
export function captureWatermarkedSelfie(
  video: HTMLVideoElement,
  meta: WatermarkMetadata
): string {
  const targetWidth = 480;
  const ratio =
    video.videoWidth > 0 && video.videoHeight > 0
      ? video.videoHeight / video.videoWidth
      : 0.75;
  const targetHeight = Math.round(targetWidth * ratio);

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D tidak didukung di browser ini.");
  }

  // Gambar foto kamera (mirror horizontal agar alami seperti selfie)
  ctx.save();
  ctx.translate(targetWidth, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
  ctx.restore();

  // Footer watermark semi-transparan
  const barHeight = 74;
  ctx.fillStyle = "rgba(15, 23, 42, 0.8)";
  ctx.fillRect(0, targetHeight - barHeight, targetWidth, barHeight);

  const formattedDate = meta.capturedAt.toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 13px sans-serif";
  ctx.fillText(`${meta.fullName} — ${meta.jabatan}`, 12, targetHeight - 52);

  ctx.fillStyle = "#5eead4";
  ctx.font = "bold 11px monospace";
  ctx.fillText(
    `${meta.locationLabel} • ${formattedDate} WIB`,
    12,
    targetHeight - 33
  );

  ctx.fillStyle = "#cbd5e1";
  ctx.font = "10.5px monospace";
  ctx.fillText(
    `GPS: ${meta.latitude.toFixed(6)}, ${meta.longitude.toFixed(6)} (±${Math.round(
      meta.accuracyMeters
    )}m)`,
    12,
    targetHeight - 15
  );

  const webpDataUrl = canvas.toDataURL("image/webp", 0.68);
  if (webpDataUrl.startsWith("data:image/webp")) {
    return webpDataUrl;
  }
  return canvas.toDataURL("image/jpeg", 0.72);
}
