// src/app/api/admin/vehicles/[id]/route.ts
import { NextResponse } from "next/server";
import { z } from "zod";
import  prisma  from "@/components/lib/db";
import { handleApiError, requireRole } from "@/app/api/_lib/route-utils";

const UpdateVehicleSchema = z.object({
  vin: z.string().optional().nullable(),
  plateNumber: z.string().optional(),
  cap_no: z.string().optional(),
  make: z.string().optional(),
  model: z.string().optional(),
  year: z.number().int().optional().nullable(),
  assignDriverId: z.string().uuid().optional().nullable(),
});

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> } ) {
  try {
    const auth = await requireRole("ADMIN", "MANAGER", "DATA_ENTRY");
    if (auth.response) return auth.response;
    const {id} = await params
    const vehicle = await prisma.vehicle.findUnique({ where: { id:id }, include: { driver: true } });
    if (!vehicle) return NextResponse.json({ ok: false, message: "Not found" }, { status: 404 });
    return NextResponse.json({ ok: true, vehicle }, { status: 200 });
  } catch (error: unknown) {
    return handleApiError(error, "app/api/vehicles/remove/[id]/route.ts");
  }
}


// ── PATCH: Remove (unassign) driver from a vehicle ───────────────────────
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> } 
) {
  try {
    const auth = await requireRole("ADMIN");
    if (auth.response) return auth.response;

    const { id } = await params;

    const vehicle = await prisma.vehicle.findUnique({
      where: { id, deletedAt: null },
      select: { id: true, driverId: true, plateNumber: true },
    });

    if (!vehicle) {
      return NextResponse.json({ ok: false, message: "Vehicle not found" }, { status: 404 });
    }

    if (!vehicle.driverId) {
      return NextResponse.json(
        { ok: false, message: "Vehicle has no driver assigned" },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      // Close the open TruckDriver history record
      await tx.truckDriver.updateMany({
        where: {
          vehicleId: id,
          driverId: vehicle.driverId!,
          to: new Date("9999-12-31"),
        },
        data: { to: new Date() },
      });

      // Unassign driver from vehicle
      await tx.vehicle.update({
        where: { id },
        data: { driverId: null, asssignDate: null },
      });
    });

    return NextResponse.json({ ok: true, message: "Driver removed successfully" }, { status: 200 });
  } catch (error: unknown) {
    return handleApiError(error, "[vehicle remove driver]");
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> } ) {
  try {
    const auth = await requireRole("ADMIN");
    if (auth.response) return auth.response;

    const {id} = await params;
    await prisma.vehicle.delete({ where: { id } });
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error: unknown) {
    return handleApiError(error, "app/api/vehicles/remove/[id]/route.ts");
  }
}
