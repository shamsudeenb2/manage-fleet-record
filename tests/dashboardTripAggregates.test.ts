import { describe, expect, it } from "vitest";
import {
  aggregateDashboardTrips,
  type DashboardTrip,
} from "../app/lib/dashboard-trip-aggregates";

const makeTrip = (overrides: Partial<DashboardTrip> = {}): DashboardTrip => ({
  vehicleId: "vehicle-1",
  driverId: "driver-1",
  despatchDate: new Date("2024-01-10T10:00:00.000Z"),
  status: "COMPLETED",
  totaldistanceKm: 100,
  odoStart: 1000,
  odoEnd: 1100,
  totalCO2Kg: 45,
  loadingPlant: "Plant A",
  destination: "North",
  fuels: [{ type: "DIESEL", qtyGiven: 20, fuelCost: 30 }],
  driver: {
    id: "driver-1",
    name: "Driver One",
    profileImage: "",
    phone: null,
  },
  vehicle: {
    id: "vehicle-1",
    plateNumber: "ABC-123",
    cap_no: "CAP-1",
  },
  ...overrides,
});

describe("dashboard trip aggregates", () => {
  it("rolls up distance, fuel, emissions, and per-vehicle/driver charts", () => {
    const trips = [
      makeTrip(),
      makeTrip({
        despatchDate: new Date("2024-01-20T10:00:00.000Z"),
        status: null,
        totaldistanceKm: null,
        odoStart: 1100,
        odoEnd: 1180,
        totalCO2Kg: null,
        destination: "South",
        fuels: [{ type: "DIESEL", qtyGiven: 10, fuelCost: 15 }],
      }),
      makeTrip({
        vehicleId: "vehicle-2",
        driverId: "driver-2",
        despatchDate: new Date("2024-02-01T10:00:00.000Z"),
        totaldistanceKm: 40,
        totalCO2Kg: 18,
        loadingPlant: null,
        destination: "North",
        status: "OPEN",
        fuels: [{ type: "CNG", qtyGiven: 10, fuelCost: 12 }],
        driver: {
          id: "driver-2",
          name: "Driver Two",
          profileImage: "",
          phone: null,
        },
        vehicle: {
          id: "vehicle-2",
          plateNumber: "XYZ-789",
          cap_no: "CAP-2",
        },
      }),
    ];

    const result = aggregateDashboardTrips(trips);

    expect(result.totalDistance).toBe(220);
    expect(result.activeVehicles).toBe(2);
    expect(result.totalFuelGiven).toBe(40);
    expect(result.totalFuelCost).toBe(57);
    expect(result.fleetFuelEfficiency).toBe(5.5);
    expect(result.estimatedCO2Kg).toBe(63);
    expect(result.fuelByType).toEqual({
      DIESEL: { qtyGiven: 30, fuelCost: 45 },
      CNG: { qtyGiven: 10, fuelCost: 12 },
    });
    expect(result.topVehicles[0]).toMatchObject({
      vehicle: { id: "vehicle-1" },
      trips: 2,
      km: 180,
      fuelQty: 30,
      fuelCost: 45,
    });
    expect(result.topDrivers.map(({ driver }) => driver?.id)).toEqual([
      "driver-1",
      "driver-2",
    ]);
    expect(result.monthlyTripTrend).toEqual([
      { month: "2024-01", count: 2 },
      { month: "2024-02", count: 1 },
    ]);
    expect(result.tripStatusChart).toEqual([
      { name: "COMPLETED", value: 1 },
      { name: "UNKNOWN", value: 1 },
      { name: "OPEN", value: 1 },
    ]);
  });

  it("returns zero efficiency when the bounded trip range has no fuel", () => {
    const result = aggregateDashboardTrips([
      makeTrip({ fuels: [], totaldistanceKm: null, odoStart: 0, odoEnd: 50 }),
    ]);

    expect(result.totalDistance).toBe(50);
    expect(result.totalFuelGiven).toBe(0);
    expect(result.fleetFuelEfficiency).toBe(0);
  });
});
