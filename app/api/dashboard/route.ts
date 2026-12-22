
// src/app/api/dashboard/route.ts
import { NextResponse } from "next/server";
import prisma from "@/components/lib/db";
import { handleApiError, requireRole } from "@/app/api/_lib/route-utils";
import { aggregateDashboardTrips } from "@/app/lib/dashboard-trip-aggregates";

// ─── Helpers ──────────────────────────────────────────────────────────────────
function parseDate(s?: string | null): Date | null {
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}
function startOf(d: Date) { const r = new Date(d); r.setHours(0,0,0,0);      return r; }
function endOf(d: Date)   { const r = new Date(d); r.setHours(23,59,59,999); return r; }
function addDays(d: Date, n: number) { return new Date(d.getTime() + n * 86_400_000); }

// Keep requested windows to at most 366 calendar days; the default remains 30 days.
const MAX_RANGE_DAYS = 366;

export async function GET(req: Request) {
  try {
    const auth = await requireRole("ADMIN", "MANAGER", "DATA_ENTRY");
    if (auth.response) return auth.response;

    const url   = new URL(req.url);
    const now   = new Date();
    let start = startOf(parseDate(url.searchParams.get("from")) ?? addDays(now, -30));
    const end = endOf(parseDate(url.searchParams.get("to")) ?? now);
    if (start <= end) {
      const earliestStart = startOf(new Date(end));
      earliestStart.setDate(earliestStart.getDate() - (MAX_RANGE_DAYS - 1));
      if (start < earliestStart) start = earliestStart;
    }

    // ── 1. Fleet totals (all-time, unfiltered) ─────────────────────────────────
    const [totalVehicles, totalDrivers] = await Promise.all([
      prisma.vehicle.count({ where: { deletedAt: null } }),
      prisma.driver.count({  where: { deletedAt: null } }),
    ]);

    // ── 2. Trips in range ──────────────────────────────────────────────────────
    const tripRangeWhere = { despatchDate: { gte: start, lte: end } };
    const [totalTrips, tripsInRange] = await Promise.all([
      prisma.trip.count({ where: tripRangeWhere }),
      prisma.trip.findMany({
        where: tripRangeWhere,
        select: {
          vehicleId: true, driverId: true,
          despatchDate: true, status: true,
          totaldistanceKm: true, odoStart: true, odoEnd: true, totalCO2Kg: true,
          loadingPlant: true, destination: true,
          fuels: { select: { type: true, qtyGiven: true, fuelCost: true } },
          driver:  { select: { id: true, name: true, profileImage: true, phone: true } },
          vehicle: { select: { id: true, plateNumber: true, cap_no: true } },
        },
      }),
    ]);


    const {
      totalDistance,
      activeVehicles,
      fuelByType,
      totalFuelGiven,
      totalFuelCost,
      fleetFuelEfficiency,
      estimatedCO2Kg,
      topVehicles,
      topDrivers,
      topFuelVehicles,
      fuelTrend,
      fuelTypes,
      monthlyTripTrend,
      loadingPlantChart,
      destinationChart,
      tripStatusChart,
    } = aggregateDashboardTrips(tripsInRange);
    const idleVehicles       = Math.max(0, totalVehicles - activeVehicles);

    // ── 4. Maintenance costs ──────────────────────────────────────────────────
    const [repairAgg, serviceAgg, partsAgg, tireAgg] = await Promise.all([
      prisma.repair.aggregate({
        _sum:  { totalCost: true },
        where: { reportedDate: { gte: start, lte: end }, deletedAt: null },
      }),
      prisma.service.aggregate({
        _sum:  { totalCost: true },
        where: { scheduledDate: { gte: start, lte: end }, deletedAt: null },
      }),
      prisma.part.aggregate({
        _sum:  { totalCost: true },
        where: { purchaseDate: { gte: start, lte: end }, deletedAt: null },
      }),
      prisma.tire.aggregate({
        _sum:  { unitCost: true },
        where: { fittedDate: { gte: start, lte: end }, deletedAt: null },
      }),
    ]);
    const totalRepairCost      = repairAgg._sum.totalCost  ?? 0;
    const totalServiceCost     = serviceAgg._sum.totalCost ?? 0;
    const totalPartsCost       = partsAgg._sum.totalCost   ?? 0;
    const totalTireCost        = tireAgg._sum.unitCost     ?? 0;
    const totalMaintenanceCost = +(totalRepairCost + totalServiceCost + totalPartsCost + totalTireCost).toFixed(2);
    const costPerKm            = totalDistance > 0
      ? +((totalFuelCost + totalMaintenanceCost) / totalDistance).toFixed(2) : 0;

    // ── 5. Repair status counts ────────────────────────────────────────────────
    const [openRepairs, criticalRepairs, vehiclesInRepairsRaw] = await Promise.all([
      prisma.repair.count({ where: { status: "OPEN", deletedAt: null } }),
      prisma.repair.count({ where: { priority: "CRITICAL", status: { in: ["OPEN", "IN_PROGRESS"] }, deletedAt: null } }),
      prisma.repair.findMany({
        where:    { status: { in: ["OPEN", "IN_PROGRESS"] }, deletedAt: null },
        select:   { vehicleId: true },
        distinct: ["vehicleId"],
      }),
    ]);
    const vehiclesInRepairs = vehiclesInRepairsRaw.length;

    // ── 6. Repair by priority breakdown (for priority chart) ──────────────────
    const repairPriorityBreakdown = await prisma.repair.groupBy({
      by:    ["priority"],
      where: { status: { in: ["OPEN", "IN_PROGRESS"] }, deletedAt: null },
      _count: { priority: true },
    });

    // ── 7. Service type breakdown ──────────────────────────────────────────────
    const serviceGroup = await prisma.service.groupBy({
      by:      ["serviceType"],
      where:   { scheduledDate: { gte: start, lte: end }, deletedAt: null },
      _count:  { serviceType: true },
      orderBy: { _count: { serviceType: "desc" } },
    });

    // ── 8. Vehicles due for service soon (next 30 days) ────────────────────────
    const soon = addDays(now, 30);
    const vehiclesDueService = await prisma.service.findMany({
      where:  { nextServiceDate: { lte: soon }, deletedAt: null },
      select: {
        id: true, nextServiceDate: true, nextServiceKm: true,
        vehicle: { select: { id: true, plateNumber: true, cap_no: true, currentOdo: true } },
      },
      orderBy:{ nextServiceDate: "asc" },
    });

    // ── 10. License alerts ─────────────────────────────────────────────────────
    const [expiredDrivers, aboutToExpireDrivers] = await Promise.all([
      prisma.driver.findMany({
        where: { licenseExp: { lt: now }, deletedAt: null },
        select: { id:true, name:true, licenseExp:true, phone:true },
      }),
      prisma.driver.findMany({
        where: { licenseExp: { gte: now, lte: soon }, deletedAt: null },
        select: { id:true, name:true, licenseExp:true, phone:true },
      }),
    ]);

    // ── 12. Monthly maintenance cost trend (split by category) ────────────────
    const [repairsForTrend, servicesForTrend, partsForTrend] = await Promise.all([
      prisma.repair.findMany({
        where:  { reportedDate: { gte: start, lte: end }, deletedAt: null },
        select: { reportedDate: true, totalCost: true },
      }),
      prisma.service.findMany({
        where:  { scheduledDate: { gte: start, lte: end }, deletedAt: null },
        select: { scheduledDate: true, totalCost: true },
      }),
      prisma.part.findMany({
        where:  { purchaseDate: { gte: start, lte: end }, deletedAt: null },
        select: { purchaseDate: true, totalCost: true },
      }),
    ]);

    const maintMonthMap: Record<string, { repair: number; service: number; parts: number }> = {};
    const ensureMonth = (m: string) => {
      if (!maintMonthMap[m]) maintMonthMap[m] = { repair: 0, service: 0, parts: 0 };
    };
    for (const r of repairsForTrend) {
      const m = new Date(r.reportedDate).toISOString().slice(0,7);
      ensureMonth(m); maintMonthMap[m].repair += r.totalCost ?? 0;
    }
    for (const s of servicesForTrend) {
      if (!s.scheduledDate) continue;
      const m = new Date(s.scheduledDate).toISOString().slice(0,7);
      ensureMonth(m); maintMonthMap[m].service += s.totalCost ?? 0;
    }
    for (const p of partsForTrend) {
      if (!p.purchaseDate) continue;
      const m = new Date(p.purchaseDate).toISOString().slice(0,7);
      ensureMonth(m); maintMonthMap[m].parts += p.totalCost ?? 0;
    }
    const maintenanceTrend = Object.entries(maintMonthMap)
      .sort(([a],[b])=>a.localeCompare(b))
      .map(([month,v])=>({ month, repair: +v.repair.toFixed(2), service: +v.service.toFixed(2), parts: +v.parts.toFixed(2), total: +(v.repair+v.service+v.parts).toFixed(2) }));

    // ── 13. Tire activity ──────────────────────────────────────────────────────
    const [tiresFitted, tiresReplaced, tiresRetreaded, tiresScrapped] = await Promise.all([
      prisma.tire.count({ where: { status:"FITTED",    fittedDate:{ gte:start, lte:end }, deletedAt:null } }),
      prisma.tire.count({ where: { status:"REPLACED",  fittedDate:{ gte:start, lte:end }, deletedAt:null } }),
      prisma.tire.count({ where: { status:"RETREADED", fittedDate:{ gte:start, lte:end }, deletedAt:null } }),
      prisma.tire.count({ where: { status:"SCRAPPED",  fittedDate:{ gte:start, lte:end }, deletedAt:null } }),
    ]);

    // ── 14. Warranty alerts ────────────────────────────────────────────────────
    const [expiredWarranties, expiringWarranties] = await Promise.all([
      prisma.part.count({ where: { warrantyExpiry: { lt: now }, deletedAt: null } }),
      prisma.part.count({ where: { warrantyExpiry: { gte: now, lte: soon }, deletedAt: null } }),
    ]);

    // ── 15. Open repairs list (for compliance tab) ────────────────────────────
    const openRepairsList = await prisma.repair.findMany({
      where:   { status: { in: ["OPEN", "IN_PROGRESS"] }, deletedAt: null },
      select:  {
        id: true, faultDesc: true, priority: true, status: true, reportedDate: true,
        vehicle: { select: { id: true, plateNumber: true, cap_no: true } },
        driver:  { select: { id: true, name: true } },
      },
      orderBy: [{ priority: "desc" }, { reportedDate: "asc" }],
      take: 20,
    });

    return NextResponse.json({
      ok: true,
      data: {
        start: start.toISOString(),
        end:   end.toISOString(),

        totals: {
          totalVehicles, totalDrivers, totalTrips,
          totalDistance,
          activeVehicles, idleVehicles,
          openRepairs, criticalRepairs, vehiclesInRepairs,
        },

        fuel: {
          byType:             fuelByType,
          totalFuelGiven,
          totalFuelCost,
          fleetFuelEfficiency,
          estimatedCO2Kg,
        },

        fuelTrend,        // array of { month, DIESEL_cost, DIESEL_qty, PETROL_cost, ... }
        fuelTypes,  // ["CNG", "DIESEL", "PETROL", ...]

        tires: { fitted: tiresFitted, replaced: tiresReplaced, retreaded: tiresRetreaded, scrapped: tiresScrapped },

        costs: {
          totalPartsCost:       +totalPartsCost.toFixed(2),
          totalRepairCost:      +totalRepairCost.toFixed(2),
          totalServiceCost:     +totalServiceCost.toFixed(2),
          totalTireCost:        +totalTireCost.toFixed(2),
          totalMaintenanceCost,
          costPerKm,
        },

        warranty: { expired: expiredWarranties, expiring: expiringWarranties },

        repairPriorityBreakdown: repairPriorityBreakdown.map(r => ({ priority: r.priority, count: r._count.priority })),
        openRepairsList,

        vehiclesDueService: vehiclesDueService.map(v => ({
          id: v.id, plateNumber: v.vehicle.plateNumber, cap_no: v.vehicle.cap_no,
          nextServiceDate: v.nextServiceDate?.toISOString() ?? null,
          nextServiceKm:   v.nextServiceKm ?? null,
          currentOdo:      v.vehicle.currentOdo ?? null,
          daysUntilDue:    v.nextServiceDate ? Math.ceil((v.nextServiceDate.getTime() - now.getTime()) / 86_400_000) : null,
        })),

        topVehicles, topDrivers, topFuelVehicles,

        license: {
          expired:       expiredDrivers.map(d => ({ ...d, licenseExp: d.licenseExp?.toISOString() ?? null })),
          aboutToExpire: aboutToExpireDrivers.map(d => ({
            ...d,
            licenseExp: d.licenseExp?.toISOString() ?? null,
            daysLeft: d.licenseExp ? Math.ceil((d.licenseExp.getTime() - now.getTime()) / 86_400_000) : null,
          })),
        },

        services: serviceGroup.map(s => ({ serviceType: s.serviceType, count: s._count.serviceType })),

        monthlyTripTrend,
        loadingPlantChart, destinationChart, tripStatusChart,
        maintenanceTrend,
      },
    }, { status: 200 });

  } catch (error: unknown) {
    return handleApiError(error, "[dashboard GET]");
  }
}
