import { describe, expect, it } from "vitest";
import {
  actualEfficiency,
  costPerKm,
  estimateCO2,
  getEstimatedFuelConsumption,
  toDieselEquivalent,
} from "../components/utils/fuelCalculations";

describe("fuel calculations", () => {
  it("converts CNG SCM to an estimated distance using the vehicle efficiency", () => {
    expect(getEstimatedFuelConsumption("CNG", "SCM", 100, 2.5)).toBe(180);
  });

  it("returns null for non-positive fuel quantities", () => {
    expect(getEstimatedFuelConsumption("DIESEL", "L", 0)).toBeNull();
    expect(estimateCO2("DIESEL", -1)).toBeNull();
    expect(toDieselEquivalent("CNG", 0)).toBeNull();
  });

  it("calculates emissions and diesel-equivalent quantities", () => {
    expect(estimateCO2("DIESEL", 100)).toBe(268);
    expect(toDieselEquivalent("CNG", 10)).toBe(13.9);
  });

  it("calculates trip efficiency and cost per kilometer", () => {
    expect(actualEfficiency(500, 200)).toBe(2.5);
    expect(costPerKm(1500, 200)).toBe(7.5);
    expect(costPerKm(1500, 0)).toBeNull();
  });
});
