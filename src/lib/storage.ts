import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { del, get, put } from "@vercel/blob";

const UPLOADS_ROOT = path.join(process.cwd(), "data", "uploads");

function isBlobStorageEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

/**
 * Menyimpan gambar data URL (JPEG/PNG/WebP) ke Vercel Blob (privat) jika tersedia,
 * atau ke folder lokal data/uploads/ saat berjalan di VPS/lokal.
 */
export async function saveBase64Image(
  dataUrl: string,
  subDir: "attendances" | "leaves"
): Promise<string> {
  const match = /^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i.exec(dataUrl);
  if (!match) {
    throw new Error("Format foto tidak valid. Harus berupa gambar JPEG/PNG/WebP.");
  }

  const rawExt = match[1].toLowerCase();
  const ext = rawExt === "jpeg" ? "jpg" : rawExt;
  const contentType = `image/${rawExt === "jpg" ? "jpeg" : rawExt}`;
  const buffer = Buffer.from(match[2], "base64");

  if (buffer.length > 5 * 1024 * 1024) {
    throw new Error("Ukuran foto melebihi batas maksimal 5 MB.");
  }

  const fileName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const relPath = `${subDir}/${fileName}`;

  if (isBlobStorageEnabled()) {
    await put(relPath, buffer, {
      access: "private",
      contentType,
      addRandomSuffix: false,
    });
  } else {
    const dirPath = path.join(UPLOADS_ROOT, subDir);
    fs.mkdirSync(dirPath, { recursive: true });
    fs.writeFileSync(path.join(dirPath, fileName), buffer);
  }

  return `/api/uploads/${relPath}`;
}

export function validateUploadSegments(segments: string[]): string | null {
  if (segments.length !== 2) return null;
  const [subDir, fileName] = segments;
  if (!["attendances", "leaves"].includes(subDir)) return null;
  if (!/^[a-zA-Z0-9._-]+$/.test(fileName)) return null;
  return `${subDir}/${fileName}`;
}

export async function readUploadedImage(
  relPath: string
): Promise<{ stream?: ReadableStream<Uint8Array>; buffer?: Buffer; contentType: string } | null> {
  const ext = path.extname(relPath).toLowerCase();
  const defaultType =
    ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";

  if (isBlobStorageEnabled()) {
    const result = await get(relPath, { access: "private" });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return null;
    }
    return {
      stream: result.stream,
      contentType: result.blob.contentType || defaultType,
    };
  }

  const fullPath = path.join(UPLOADS_ROOT, relPath);
  if (!fs.existsSync(fullPath)) return null;
  return {
    buffer: fs.readFileSync(fullPath),
    contentType: defaultType,
  };
}

/**
 * Menghapus file foto dari Vercel Blob atau disk lokal berdasarkan URL '/api/uploads/...'.
 */
export async function deleteUploadedImage(photoUrl: string | null | undefined): Promise<boolean> {
  if (!photoUrl || !photoUrl.startsWith("/api/uploads/")) {
    return false;
  }
  const relPath = validateUploadSegments(
    photoUrl.replace("/api/uploads/", "").split("/")
  );
  if (!relPath) return false;

  if (isBlobStorageEnabled()) {
    try {
      await del(relPath);
      return true;
    } catch {
      return false;
    }
  }

  const fullPath = path.join(UPLOADS_ROOT, relPath);
  if (fs.existsSync(fullPath)) {
    fs.unlinkSync(fullPath);
    return true;
  }
  return false;
}
