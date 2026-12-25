import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { readUploadedImage, validateUploadSegments } from "@/lib/storage";

export async function GET(
  _request: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { path: segments } = await context.params;
  const relPath = validateUploadSegments(segments);
  if (!relPath) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const media = await readUploadedImage(relPath);
  if (!media) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const body = media.stream ?? (media.buffer ? new Uint8Array(media.buffer) : null);
  if (!body) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": media.contentType,
      "Cache-Control": "private, max-age=86400",
    },
  });
}
