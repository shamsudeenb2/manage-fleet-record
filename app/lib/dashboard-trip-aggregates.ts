export interface DashboardTrip {
  vehicleId: string;
  driverId: string | null;
  despatchDate: Date;
  status: string | null;
  totaldistanceKm: number | null;
  odoStart: number | null;
  odoEnd: number | null;
  totalCO2Kg: number | null;
  loadingPlant: string | null;
  destination: string | null;
  fuels: Array<{
    type: string;
    qtyGiven: number;
    fuelCost: number | null;
  }>;
  driver: {
    id: string;
    name: string;
    profileImage: string;
    phone: string | null;
  } | null;
  vehicle: {
    id: string;
    plateNumber: string;
    cap_no: string;
  };
}

interface VehicleTripTotals {
  count: number;
  km: number;
  fuelQty: number;
  fuelCost: number;
  vehicle: DashboardTrip["vehicle"];
}

interface DriverTripTotals {
  count: number;
  km: number;
  driver: DashboardTrip["driver"];
}

export function aggregateDashboardTrips(trips: DashboardTrip[]) {
  const distance = (trip: DashboardTrip) =>
    trip.totaldistanceKm ??
    (trip.odoEnd != null && trip.odoStart != null ? trip.odoEnd - trip.odoStart : 0);

  const totalDistance = +trips.reduce((sum, trip) => sum + (distance(trip) || 0), 0).toFixed(2);
  const activeVehicles = new Set(trips.map(trip => trip.vehicleId)).size;

  const fuelByType: Record<string, { qtyGiven: number; fuelCost: number }> = {};
  for (const trip of trips) {
    for (const fuel of trip.fuels) {
      if (!fuelByType[fuel.type]) fuelByType[fuel.type] = { qtyGiven: 0, fuelCost: 0 };
      fuelByType[fuel.type].qtyGiven += fuel.qtyGiven ?? 0;
      fuelByType[fuel.type].fuelCost += fuel.fuelCost ?? 0;
    }
  }

  const totalFuelGiven = +Object.values(fuelByType)
    .reduce((sum, fuel) => sum + fuel.qtyGiven, 0).toFixed(2);
  const totalFuelCost = +Object.values(fuelByType)
    .reduce((sum, fuel) => sum + fuel.fuelCost, 0).toFixed(2);
  const fleetFuelEfficiency = totalFuelGiven > 0
    ? +(totalDistance / totalFuelGiven).toFixed(2)
    : 0;
  const estimatedCO2Kg = +trips
    .reduce((sum, trip) => sum + (trip.totalCO2Kg ?? 0), 0).toFixed(2);

  const vehicleTripMap = new Map<string, VehicleTripTotals>();
  const driverTripMap = new Map<string, DriverTripTotals>();
  for (const trip of trips) {
    const km = distance(trip) || 0;
    const previousVehicle = vehicleTripMap.get(trip.vehicleId) ?? {
      count: 0, km: 0, fuelQty: 0, fuelCost: 0, vehicle: trip.vehicle,
    };
    const fuelQty = trip.fuels.reduce((sum, fuel) => sum + (fuel.qtyGiven ?? 0), 0);
    const fuelCost = trip.fuels.reduce((sum, fuel) => sum + (fuel.fuelCost ?? 0), 0);
    vehicleTripMap.set(trip.vehicleId, {
      count: previousVehicle.count + 1,
      km: previousVehicle.km + km,
      fuelQty: previousVehicle.fuelQty + fuelQty,
      fuelCost: previousVehicle.fuelCost + fuelCost,
      vehicle: previousVehicle.vehicle ?? trip.vehicle,
    });

    if (trip.driverId) {
      const previousDriver = driverTripMap.get(trip.driverId) ?? {
        count: 0, km: 0, driver: trip.driver,
      };
      driverTripMap.set(trip.driverId, {
        count: previousDriver.count + 1,
        km: previousDriver.km + km,
        driver: previousDriver.driver ?? trip.driver,
      });
    }
  }

  const topVehicles = [...vehicleTripMap.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .map(vehicle => ({
      vehicle: vehicle.vehicle,
      trips: vehicle.count,
      km: +vehicle.km.toFixed(1),
      fuelQty: +vehicle.fuelQty.toFixed(2),
      fuelCost: +vehicle.fuelCost.toFixed(2),
    }));
  const topDrivers = [...driverTripMap.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .map(driver => ({
      driver: driver.driver,
      trips: driver.count,
      km: +driver.km.toFixed(1),
    }));
  const topFuelVehicles = [...vehicleTripMap.values()]
    .sort((a, b) => b.fuelCost - a.fuelCost)
    .slice(0, 5)
    .map(vehicle => ({
      vehicle: vehicle.vehicle,
      qty: +vehicle.fuelQty.toFixed(2),
      cost: +vehicle.fuelCost.toFixed(2),
    }));

  const monthlyTripMap: Record<string, number> = {};
  const fuelTrendMap: Record<string, Record<string, { cost: number; qty: number }>> = {};
  const plantMap: Record<string, number> = {};
  const destinationMap: Record<string, number> = {};
  const statusMap: Record<string, number> = {};

  for (const trip of trips) {
    const month = trip.despatchDate.toISOString().slice(0, 7);
    monthlyTripMap[month] = (monthlyTripMap[month] ?? 0) + 1;
    if (trip.loadingPlant) plantMap[trip.loadingPlant] = (plantMap[trip.loadingPlant] ?? 0) + 1;
    if (trip.destination) destinationMap[trip.destination] = (destinationMap[trip.destination] ?? 0) + 1;
    const status = trip.status || "UNKNOWN";
    statusMap[status] = (statusMap[status] ?? 0) + 1;

    for (const fuel of trip.fuels) {
      if (!fuelTrendMap[month]) fuelTrendMap[month] = {};
      const type = fuel.type ?? "UNKNOWN";
      if (!fuelTrendMap[month][type]) fuelTrendMap[month][type] = { cost: 0, qty: 0 };
      fuelTrendMap[month][type].cost += fuel.fuelCost ?? 0;
      fuelTrendMap[month][type].qty += fuel.qtyGiven ?? 0;
    }
  }

  const fuelTypes = [...new Set(
    Object.values(fuelTrendMap).flatMap(month => Object.keys(month)),
  )].sort();
  const fuelTrend = Object.entries(fuelTrendMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, byType]) => {
      const row: Record<string, string | number> = { month };
      for (const type of fuelTypes) {
        row[`${type}_cost`] = byType[type]?.cost ?? 0;
        row[`${type}_qty`] = byType[type]?.qty ?? 0;
      }
      return row;
    });

  const monthlyTripTrend = Object.entries(monthlyTripMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, count]) => ({ month, count }));
  const loadingPlantChart = Object.entries(plantMap)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 10)
    .map(([name, value]) => ({ name, value }));
  const destinationChart = Object.entries(destinationMap)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 8)
    .map(([name, value]) => ({ name, value }));
  const tripStatusChart = Object.entries(statusMap)
    .map(([name, value]) => ({ name, value }));

  return {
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
  };
}
