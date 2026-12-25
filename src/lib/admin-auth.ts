import { NextResponse } from "next/server";
import { getSessionUser, type SessionPayload } from "./auth";

export async function requireAdmin(): Promise<
  { session: SessionPayload; errorResponse: null } | { session: null; errorResponse: NextResponse }
> {
  const session = await getSessionUser();
  if (!session) {
    return {
      session: null,
      errorResponse: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (session.role !== "admin" && session.role !== "lurah") {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: "Akses khusus Admin / Lurah." },
        { status: 403 }
      ),
    };
  }
  return { session, errorResponse: null };
}
