// src/app/api/auth/users/driver/fingerprint/route.ts
import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/components/lib/db";
import { handleApiError, parseJson, requireRole } from "@/app/api/_lib/route-utils";

const FingerprintSchema = z.object({
  driverId:    z.string().uuid("Invalid driver ID"),
  fingerprint: z.string().min(1, "Fingerprint data is required"),
});

// ── POST: Save fingerprint for a driver ────────────────────────────────
export async function POST(req: Request) {
  try {
    const auth = await requireRole("ADMIN", "DATA_ENTRY");
    if (auth.response) return auth.response;
    const parsed = await parseJson(req, FingerprintSchema);
    if (parsed.response) return parsed.response;

    const { driverId, fingerprint } = parsed.data;

    // Verify driver exists and is not deleted
    const driver = await prisma.driver.findUnique({
      where: { id: driverId, deletedAt: null },
      select: { id: true, name: true },
    });

    if (!driver) {
      return NextResponse.json({ ok: false, message: "Driver not found" }, { status: 404 });
    }

    const updated = await prisma.driver.update({
      where: { id: driverId },
      data: { fingerPrint: fingerprint },
      select: { id: true, name: true },
    });

    return NextResponse.json(
      { ok: true, success: true, id: updated.id, name: updated.name },
      { status: 200 }
    );
  } catch (error: unknown) {
    return handleApiError(error, "[fingerprint POST]", "Failed to store biometric data", {
      error: "Failed to store biometric data",
    });
  }
}

// ── DELETE: Clear fingerprint for a driver ─────────────────────────────
export async function DELETE(req: Request) {
  try {
    const auth = await requireRole("ADMIN");
    if (auth.response) return auth.response;

    const url = new URL(req.url);
    const driverId = url.searchParams.get("driverId");

    if (!driverId) {
      return NextResponse.json({ ok: false, message: "driverId query param is required" }, { status: 400 });
    }

    const driver = await prisma.driver.findUnique({
      where: { id: driverId, deletedAt: null },
      select: { id: true },
    });

    if (!driver) {
      return NextResponse.json({ ok: false, message: "Driver not found" }, { status: 404 });
    }

    await prisma.driver.update({
      where: { id: driverId },
      data: { fingerPrint: "" },
    });

    return NextResponse.json({ ok: true, message: "Fingerprint cleared" }, { status: 200 });
  } catch (error: unknown) {
    return handleApiError(error, "[fingerprint DELETE]");
  }
}
