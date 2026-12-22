import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/components/lib/db";
import {
  getPrismaErrorDetails,
  handleApiError,
  parseJson,
  requireRole,
} from "@/app/api/_lib/route-utils";

const CreateVehicleSchema = z.object({
  vin: z.string().min(1).optional().nullable(),
  plateNumber: z.string().min(2, "Plate number is required"),
  cap_no: z.string().min(1, "CAP number is required"),
  make: z.string().optional().nullable(),
  model: z.string().optional().nullable(),
  year: z.coerce.number().int().min(1900).max(new Date().getFullYear() + 1).optional().nullable(),
  fuelType: z
    .enum(["DIESEL", "PETROL", "CNG", "ELECTRIC", "OTHER"])
    .default("DIESEL"),
  fuelEfficiencyKmPerUnit: z.coerce.number().positive().optional().nullable(),
  vehicleImg: z.string().optional().nullable(),
  assignDriverId: z.string().uuid("Invalid driver ID format").optional().nullable(),
});

// ── GET: List vehicles with pagination, search, and optional filters ─────
export async function GET(req: Request) {
  try {
    const auth = await requireRole("ADMIN", "MANAGER", "DATA_ENTRY");
    if (auth.response) return auth.response;
    const url = new URL(req.url);
    const page  = Math.max(1, Number(url.searchParams.get("page")  ?? 1));
    const limit = Math.min(Math.max(1, Number(url.searchParams.get("limit") ?? 10)), 100);
    const search     = url.searchParams.get("search")     ?? "";
    const fuelType   = url.searchParams.get("fuelType");   // optional filter
    const hasDriver  = url.searchParams.get("hasDriver");  // "true" | "false"

    const where: Record<string, unknown> = { deletedAt: null };

    if (search) {
      where.OR = [
        { plateNumber: { contains: search, mode: "insensitive" } },
        { vin:         { contains: search, mode: "insensitive" } },
        { cap_no:      { contains: search, mode: "insensitive" } },
        { make:        { contains: search, mode: "insensitive" } },
        { model:       { contains: search, mode: "insensitive" } },
      ];
    }

    if (fuelType && fuelType !== "ALL") {
      where.fuelType = fuelType;
    }

    if (hasDriver === "true")  where.driverId = { not: null };
    if (hasDriver === "false") where.driverId = null;

    const [items, total] = await Promise.all([
      prisma.vehicle.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          driver: {
            select: { id: true, name: true, phone: true, profileImage: true },
          },
        },
      }),
      prisma.vehicle.count({ where }),
    ]);

    return NextResponse.json(
      { ok: true, items, total, page, limit, pages: Math.ceil(total / limit) },
      { status: 200 }
    );
  } catch (error: unknown) {
    return handleApiError(error, "[vehicles GET]");
  }
}

// ── POST: Create a new vehicle ────────────────────────────────────────────
export async function POST(req: Request) {
  try {
    const auth = await requireRole("ADMIN", "DATA_ENTRY");
    if (auth.response) return auth.response;

    const parsed = await parseJson(req, CreateVehicleSchema);
    if (parsed.response) return parsed.response;

    const {
      vin,
      plateNumber,
      cap_no,
      make,
      model,
      year,
      fuelType,
      fuelEfficiencyKmPerUnit,
      vehicleImg,
      assignDriverId,
    } = parsed.data;

    // Validate driver if provided
    let assignDate: Date | null = null;
    if (assignDriverId) {
      const driver = await prisma.driver.findUnique({
        where: { id: assignDriverId },
        include: { vehicle: true },
      });
      if (!driver) {
        return NextResponse.json({ ok: false, message: "Driver not found" }, { status: 404 });
      }
      if (driver.vehicle) {
        return NextResponse.json(
          { ok: false, message: `Driver is already assigned to vehicle ${driver.vehicle.plateNumber}` },
          { status: 409 }
        );
      }
      assignDate = new Date();
    }

    const created = await prisma.$transaction(async (tx) => {
      const vehicle = await tx.vehicle.create({
        data: {
          vin,
          plateNumber,
          cap_no,
          make,
          model,
          year,
          vehicleImg,
          fuelType,
          fuelEfficiencyKmPerUnit,
          asssignDate: assignDate,
          driverId: assignDriverId ?? null,
        },
      });

      // Create TruckDriver history record if driver is being assigned
      if (assignDriverId && assignDate) {
        await tx.truckDriver.create({
          data: {
            vehicleId: vehicle.id,
            driverId: assignDriverId,
            from: assignDate,
            // "to" is set far in the future to represent an open-ended assignment
            to: new Date("9999-12-31"),
          },
        });
      }

      return tx.vehicle.findUnique({
        where: { id: vehicle.id },
        include: {
          driver: {
            select: { id: true, name: true, phone: true, profileImage: true },
          },
        },
      });
    });

    return NextResponse.json({ ok: true, vehicle: created }, { status: 201 });
  } catch (error: unknown) {
    const prismaError = getPrismaErrorDetails(error);
    if (prismaError?.code === "P2002") {
      const fields = prismaError.target.join(", ");
      return NextResponse.json(
        { ok: false, message: `A vehicle with that ${fields} already exists` },
        { status: 409 }
      );
    }

    return handleApiError(error, "[vehicles POST]");
  }
}
