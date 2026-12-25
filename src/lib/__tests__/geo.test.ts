import test from "node:test";
import assert from "node:assert/strict";
import {
  haversineDistanceMeters,
  classifyLocation,
  evaluateGpsSamples,
  checkImpossibleTravel,
} from "../geo.ts";

test("haversineDistanceMeters calculates ~0m for identical points and reasonable distance for nearby points", () => {
  const same = haversineDistanceMeters(-6.914744, 107.60981, -6.914744, 107.60981);
  assert.equal(same, 0);

  const nearby = haversineDistanceMeters(-6.914744, 107.60981, -6.91481, 107.60978);
  assert.ok(nearby > 5 && nearby < 15, `Expected ~8m, got ${nearby}`);
});

test("classifyLocation classifies inside radius as di_kantor and outside as dinas_luar with POI match", () => {
  const office = { latitude: -6.914744, longitude: 107.60981, office_radius_m: 100 };
  const pois = [
    {
      id: 1,
      name: "Kantor Kecamatan Sukamaju",
      category: "kecamatan",
      latitude: -6.9092,
      longitude: 107.6145,
      radius_m: 120,
    },
  ];

  const atOffice = classifyLocation({
    latitude: -6.91481,
    longitude: 107.60978,
    office,
    knownLocations: pois,
  });
  assert.equal(atOffice.locationCategory, "di_kantor");
  assert.equal(atOffice.matchedPoiId, null);

  const atKecamatan = classifyLocation({
    latitude: -6.90922,
    longitude: 107.61453,
    office,
    knownLocations: pois,
  });
  assert.equal(atKecamatan.locationCategory, "dinas_luar");
  assert.equal(atKecamatan.matchedPoiId, 1);
  assert.equal(atKecamatan.matchedPoiName, "Kantor Kecamatan Sukamaju");
});

test("evaluateGpsSamples rejects poor accuracy and flags static fake-GPS patterns", () => {
  const poor = evaluateGpsSamples(
    [{ latitude: -6.91, longitude: 107.61, accuracy: 150, timestamp: 1000 }],
    75
  );
  assert.equal(poor.isAccuracyRejected, true);
  assert.ok(poor.anomalyFlags.length > 0);

  const suspiciousStatic = evaluateGpsSamples(
    [
      { latitude: -6.91, longitude: 107.61, accuracy: 5, timestamp: 1000 },
      { latitude: -6.91, longitude: 107.61, accuracy: 5, timestamp: 2000 },
      { latitude: -6.91, longitude: 107.61, accuracy: 5, timestamp: 3000 },
    ],
    75
  );
  assert.equal(suspiciousStatic.isAccuracyRejected, false);
  assert.ok(
    suspiciousStatic.anomalyFlags.some((f) => f.includes("statis")),
    "Should flag static coordinates and integer accuracy"
  );
});

test("checkImpossibleTravel detects >120 km/h jumps across >500m", () => {
  const normal = checkImpossibleTravel({
    prevLat: -6.914744,
    prevLon: 107.60981,
    prevTimeIso: "2026-12-25T01:00:00.000Z",
    currLat: -6.9092,
    currLon: 107.6145,
    currTimeIso: "2026-12-25T01:10:00.000Z",
  });
  assert.equal(normal.isAnomaly, false);

  const jump = checkImpossibleTravel({
    prevLat: -6.914744,
    prevLon: 107.60981,
    prevTimeIso: "2026-12-25T01:00:00.000Z",
    currLat: -6.208763,
    currLon: 106.845599,
    currTimeIso: "2026-12-25T01:05:00.000Z",
  });
  assert.equal(jump.isAnomaly, true);
  assert.ok(jump.speedKmh > 120);
});
