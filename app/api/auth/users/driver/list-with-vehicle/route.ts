import { NextResponse } from "next/server";
import  prisma  from "@/components/lib/db";
import { handleApiError, requireRole } from "@/app/api/_lib/route-utils";

export async function GET(req: Request) {
  try {
    const auth = await requireRole("ADMIN", "MANAGER", "DATA_ENTRY");
    if (auth.response) return auth.response;
    const url = new URL(req.url);
    // const available = url.searchParams.get("available"); 
    const available ="true"
    //  const where: any = { deletedAt: null };
    const where = available === "true"
      ? { vehicle: { isNot: null }, deletedAt: null } // drivers with assigned vehicle
      : {};

    const drivers = await prisma.driver.findMany({
      where,
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        phone: true,
        vehicle: true,
      },
    });

    return NextResponse.json({ ok: true, drivers }, { status: 200 });
  } catch (error: unknown) {
    return handleApiError(error, "GET /api/drivers error:");
  }
}

