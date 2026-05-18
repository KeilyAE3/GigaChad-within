import { describe, expect, it } from "vitest";
import { getRoutineInterval, secondsUntilSchedule, shouldNotifySchedule } from "./reminders";

describe("reminder helpers", () => {
  const routines = {
    waterIntervalSec: 60,
    stretchIntervalSec: 90,
    eyeRestIntervalSec: 120,
  };

  it("returns routine intervals by reminder type", () => {
    expect(getRoutineInterval(routines, "water")).toBe(60);
    expect(getRoutineInterval(routines, "stretch")).toBe(90);
    expect(getRoutineInterval(routines, "eye")).toBe(120);
  });

  it("calculates seconds until a schedule time on the same day", () => {
    const now = new Date("2026-05-07T10:29:30");
    expect(secondsUntilSchedule("10:30", now)).toBe(30);
  });

  it("notifies only inside the configured lead window", () => {
    const now = new Date("2026-05-07T10:29:30");
    expect(shouldNotifySchedule("10:30", 60, now)).toBe(true);
    expect(shouldNotifySchedule("10:31", 60, now)).toBe(false);
  });
});
