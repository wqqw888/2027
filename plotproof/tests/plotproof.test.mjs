/**
 * PlotProof Node 22 原生自动化单元测试套件
 * 覆盖：oaw-geo-guard 隐私模糊与PII拦截、确定性评分引擎、乐观锁版本号、不可逆确认弹窗与 Bridge Actions
 */
import test from "node:test";
import assert from "node:assert/strict";
import { fuzzCoordinates, scrubOutboundRequest, computeEvidenceDigest } from "../kit/oaw-geo-guard.js";
import { evaluatePlot } from "../core/analyzer.js";
import { PRESET_LANDMARKS } from "../core/geo_engine.js";
import { App } from "../script.js";
import { registerActions } from "../site-actions.js";
import { registerActions as registerBridgeActions } from "../bridge/bridge-actions.js";
import { AssistantMount } from "../site.js";

test("oaw-geo-guard: fuzzCoordinates quantizes exact coordinates into coarse privacy cells", () => {
  const res = fuzzCoordinates(42.3604, -71.0873, 0.1);
  assert.equal(res.ok, true);
  assert.equal(res.fuzzedLat, 42.35);
  assert.equal(res.fuzzedLon, -71.05);
  assert.match(res.cellId, /^CELL_0\.1deg_N42\.35_W71\.05$/);

  const bad = fuzzCoordinates(120, 0, 0.1);
  assert.equal(bad.ok, false);
});

test("oaw-geo-guard: scrubOutboundRequest redacts street addresses, emails, phones, and local secrets", () => {
  const out = scrubOutboundRequest(
    "Check 75 Amherst St for alice@example.com phone 617-555-0199 income 9500",
    ["9500"]
  );
  assert.equal(out.hadRedactions, true);
  assert.ok(!out.cleanText.includes("75 Amherst St"));
  assert.ok(!out.cleanText.includes("alice@example.com"));
  assert.ok(!out.cleanText.includes("617-555-0199"));
  assert.ok(!out.cleanText.includes("9500"));
});

test("oaw-geo-guard: computeEvidenceDigest is deterministic and tamper-evident", async () => {
  const a = await computeEvidenceDigest({ b: 2, a: 1 });
  const b = await computeEvidenceDigest({ a: 1, b: 2 });
  const c = await computeEvidenceDigest({ a: 1, b: 3 });
  assert.equal(a.digest, b.digest);
  assert.notEqual(a.digest, c.digest);
  assert.equal(a.algorithm, "SHA-256");
});

test("analyzer: deterministic 4-pillar scoring and 30% housing budget red flag", () => {
  const mit = PRESET_LANDMARKS[0];
  const raw = {
    inspectedAt: "2026-12-20T00:00:00Z",
    location: { displayName: mit.label, lat: mit.lat, lon: mit.lon, mapUrl: "https://osm.org" },
    neighborhood: { pois: mit.fallback.pois, live: false, sourceName: "test" },
    environment: { elevationM: mit.fallback.elevationM, airQuality: mit.fallback.airQuality, flood: mit.fallback.flood, sources: {} },
    seismic: mit.fallback.quakes
  };
  const evalGood = evaluatePlot(raw, { monthlyIncomeUsd: 12000, askingHousingUsd: 2400 });
  assert.equal(evalGood.budgetAnalysis.status, "comfortable");
  assert.equal(evalGood.budgetAnalysis.ratioPct, 20);

  const evalBad = evaluatePlot(raw, { monthlyIncomeUsd: 5000, askingHousingUsd: 2500, respiratorySensitive: true });
  assert.equal(evalBad.budgetAnalysis.status, "red_flag_overburdened");
  assert.ok(evalBad.flags.some(f => f.code === "BUDGET_EXCEEDS_30PCT"));
});

test("site-actions & AssistantMount: registers 6 actions, enforces optimistic version lock and dialog details", async () => {
  const registry = new Map();
  registerActions({ register: def => registry.set(def.name, def) });
  assert.deepEqual([...registry.keys()], [
    "get_workspace_state",
    "inspect_address",
    "fuzz_location_privacy",
    "compare_saved_plots",
    "set_household_profile",
    "seal_diligence_dossier"
  ]);
  assert.equal(registry.get("seal_diligence_dossier").effect, "irreversible");

  // 注入一条测试地点数据验证乐观锁与存证
  const mit = PRESET_LANDMARKS[0];
  const raw = {
    inspectedAt: "2026-12-20T00:00:00Z",
    location: { displayName: mit.label, lat: mit.lat, lon: mit.lon, geocoder: "test", mapUrl: "https://osm.org" },
    neighborhood: { pois: mit.fallback.pois, live: false, sourceName: "test" },
    environment: { elevationM: 5, airQuality: mit.fallback.airQuality, flood: mit.fallback.flood, liveFlags: {}, sources: { airQuality: "a", elevation: "e", flood: "f" } },
    seismic: { ...mit.fallback.quakes, sourceUrl: "u" }
  };
  App.page.plots = [{ id: "p_test", raw, analysis: evaluatePlot(raw, {}) }];
  App.page.activePlotId = "p_test";
  App.page.version = 5;

  // 错误版本号必须被只读检查和确认弹窗拒绝
  const staleReview = AssistantMount.reviewDetails("seal_diligence_dossier", { label: "Test", expectedVersion: 4 });
  assert.ok(staleReview.refusal && staleReview.refusal.includes("Stale workspaceVersion"));

  // 正确版本号通过审查并生成 SHA-256 存证且不包含明文收入
  App.page.setHouseholdProfile({ monthlyIncomeUsd: 8888, askingHousingUsd: 2222 });
  const vNow = App.page.version;
  const goodReview = AssistantMount.reviewDetails("seal_diligence_dossier", { label: "MIT Test", expectedVersion: vNow });
  assert.equal(goodReview.refusal, undefined);
  assert.equal(goodReview["Dossier label"], "MIT Test");

  const sealed = await App.page.sealDossier({ label: "MIT Test", expectedVersion: vNow });
  assert.equal(sealed.ok, true);
  assert.match(sealed.dossier.dossierId, /^PP-[A-F0-9]{10}$/);
  assert.ok(!JSON.stringify(sealed.dossier).includes("8888"));
});

test("bridge-actions: exposes exactly 3 public read-only actions to all callers (*)", () => {
  const bridgeReg = new Map();
  registerBridgeActions({ register: def => bridgeReg.set(def.name, def) });
  assert.deepEqual([...bridgeReg.keys()], [
    "get_workspace_state",
    "inspect_address",
    "fuzz_location_privacy"
  ]);
  for (const def of bridgeReg.values()) {
    assert.equal(def.effect, "read");
    assert.equal(def.availability, "bridge");
    assert.deepEqual(def.callerOrigins, ["*"]);
  }
});
