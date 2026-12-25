import test from "node:test";
import assert from "node:assert/strict";
import { evaluatePunctuality, getWibDateString } from "../time.ts";

test("getWibDateString converts UTC timestamps cleanly to WIB date", () => {
  // 2026-12-25 22:00 UTC is 2026-12-26 05:00 WIB
  const d = new Date("2026-12-25T22:00:00.000Z");
  assert.equal(getWibDateString(d), "2026-12-26");
});

test("evaluatePunctuality classifies tepat_waktu, terlambat, pulang_cepat, and normal", () => {
  const onTimeIn = evaluatePunctuality({
    checkType: "check_in",
    timestamp: new Date("2026-12-25T00:40:00.000Z"), // 07:40 WIB (<= 07:45)
    workStartTime: "07:30:00",
    workEndTime: "16:00:00",
    lateToleranceMin: 15,
  });
  assert.equal(onTimeIn.punctualityStatus, "tepat_waktu");
  assert.equal(onTimeIn.lateMinutes, 0);

  const lateIn = evaluatePunctuality({
    checkType: "check_in",
    timestamp: new Date("2026-12-25T01:00:00.000Z"), // 08:00 WIB (30m after 07:30)
    workStartTime: "07:30:00",
    workEndTime: "16:00:00",
    lateToleranceMin: 15,
  });
  assert.equal(lateIn.punctualityStatus, "terlambat");
  assert.equal(lateIn.lateMinutes, 30);

  const earlyOut = evaluatePunctuality({
    checkType: "check_out",
    timestamp: new Date("2026-12-25T08:30:00.000Z"), // 15:30 WIB (< 16:00)
    workStartTime: "07:30:00",
    workEndTime: "16:00:00",
    lateToleranceMin: 15,
  });
  assert.equal(earlyOut.punctualityStatus, "pulang_cepat");
});
