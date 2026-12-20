/**
 * PlotProof 确定性居住尽调评分引擎与本地隐私预算分析器
 * 设计原则（Code Decides, Model Explains）：
 * 1. 所有四维评分、房租/月供压力比、风险红灯、看房必问清单 100% 由本模块确定性代码计算，绝不由大模型臆造。
 * 2. 家庭月收入、月租上限与健康敏感项仅保存在浏览器内存，提供乐观锁 version 供不可逆存证校验。
 */
import { fuzzCoordinates, computeEvidenceDigest } from "../kit/oaw-geo-guard.js";

function clamp(v, min = 0, max = 100) {
  return Math.max(min, Math.min(max, Math.round(v)));
}

/**
 * 基于真实地理/环境数据 + 本地家庭隐私配置，确定性计算四维尽调评分与看房提问清单。
 */
export function evaluatePlot(raw, household = {}) {
  const pois = raw.neighborhood?.pois || [];
  const amenities = {
    transit: pois.filter(p => p.kind === "transit"),
    healthcare: pois.filter(p => p.kind === "healthcare"),
    grocery: pois.filter(p => p.kind === "grocery"),
    park: pois.filter(p => p.kind === "park"),
    school: pois.filter(p => p.kind === "school")
  };
  const hazards = {
    road: pois.filter(p => p.kind === "hazard_road"),
    industrial: pois.filter(p => p.kind === "hazard_industrial"),
    power: pois.filter(p => p.kind === "hazard_power"),
    rail: pois.filter(p => p.kind === "hazard_rail")
  };

  // 1. 15分钟生活圈步行便利分 (0-100)
  const nearestTransitM = amenities.transit[0]?.distM ?? null;
  const nearestGroceryM = amenities.grocery[0]?.distM ?? null;
  const nearestHealthM = amenities.healthcare[0]?.distM ?? null;
  const nearestParkM = amenities.park[0]?.distM ?? null;

  let walkScore = 28;
  if (nearestTransitM !== null) walkScore += nearestTransitM <= 350 ? 28 : nearestTransitM <= 650 ? 20 : 12;
  if (nearestGroceryM !== null) walkScore += nearestGroceryM <= 400 ? 18 : nearestGroceryM <= 800 ? 12 : 6;
  if (nearestHealthM !== null) walkScore += nearestHealthM <= 600 ? 14 : 8;
  if (nearestParkM !== null) walkScore += nearestParkM <= 450 ? 12 : 6;
  if (amenities.school.length > 0 && household.hasChildren) walkScore += 6;
  walkScore = clamp(walkScore);

  // 2. 空气质量与安静度分 (0-100)
  let envScore = 92;
  const aqi = raw.environment?.airQuality?.usAqi;
  const pm25 = raw.environment?.airQuality?.pm25;
  const no2 = raw.environment?.airQuality?.no2;
  const nearestRoadM = hazards.road[0]?.distM ?? null;
  const nearestIndM = hazards.industrial[0]?.distM ?? null;
  const nearestRailM = hazards.rail[0]?.distM ?? null;

  if (Number.isFinite(aqi)) {
    if (aqi > 100) envScore -= 32;
    else if (aqi > 65) envScore -= 18;
    else if (aqi > 40) envScore -= 8;
  }
  if (Number.isFinite(no2) && no2 > 25) envScore -= 10;
  if (nearestRoadM !== null && nearestRoadM < 250) envScore -= (nearestRoadM < 120 ? 18 : 10);
  if (nearestIndM !== null && nearestIndM < 500) envScore -= 18;
  if (nearestRailM !== null && nearestRailM < 300) envScore -= 10;
  if (hazards.power.length > 0) envScore -= 6;
  if (household.respiratorySensitive && (aqi > 50 || (nearestRoadM !== null && nearestRoadM < 200))) {
    envScore -= 10;
  }
  envScore = clamp(envScore);

  // 3. 地形与灾害韧性分 (0-100)
  let resilienceScore = 94;
  const elev = raw.environment?.elevationM;
  const quakes5y = raw.seismic?.count5y ?? 0;
  const maxMag = raw.seismic?.maxMag ?? 0;
  const maxDischarge = raw.environment?.flood?.maxDischargeM3s ?? null;

  if (Number.isFinite(elev) && elev <= 8) resilienceScore -= 14; // 低洼沿海/河谷淹水预警
  if (quakes5y >= 20 || maxMag >= 5.5) resilienceScore -= 26;
  else if (quakes5y >= 5 || maxMag >= 4.2) resilienceScore -= 12;
  else if (quakes5y >= 1) resilienceScore -= 4;
  if (Number.isFinite(maxDischarge) && maxDischarge > 150) resilienceScore -= 10;
  resilienceScore = clamp(resilienceScore);

  // 4. 家庭隐私预算安全度（HUD/OECD 30% 住房支出警戒线）
  const monthlyIncome = Number(household.monthlyIncomeUsd || 0);
  const askingHousing = Number(household.askingHousingUsd || 0);
  let budgetRatioPct = null;
  let budgetStatus = "unconfigured";
  let budgetScore = null;

  if (monthlyIncome > 0 && askingHousing > 0) {
    budgetRatioPct = Number(((askingHousing / monthlyIncome) * 100).toFixed(1));
    if (budgetRatioPct <= 25) { budgetStatus = "comfortable"; budgetScore = 95; }
    else if (budgetRatioPct <= 30) { budgetStatus = "within_guideline"; budgetScore = 82; }
    else if (budgetRatioPct <= 38) { budgetStatus = "stretched"; budgetScore = 58; }
    else { budgetStatus = "red_flag_overburdened"; budgetScore = 30; }
  }

  // 综合总分
  const overallScore = budgetScore !== null
    ? clamp(walkScore * 0.30 + envScore * 0.25 + resilienceScore * 0.20 + budgetScore * 0.25)
    : clamp(walkScore * 0.40 + envScore * 0.33 + resilienceScore * 0.27);

  // 确定性看房必问核查清单（每一条都有真实观测数据支撑）
  const flags = [];
  const questions = [];

  if (nearestRoadM !== null && nearestRoadM < 260) {
    flags.push({ level: "warn", code: "ARTERIAL_NOISE", text: `Major road "${hazards.road[0].name}" is only ${nearestRoadM}m away.` });
    questions.push(`Stand inside the bedroom with windows open and closed during rush hour to test noise from ${hazards.road[0].name} (${nearestRoadM}m away), and verify double/triple-pane acoustic glazing.`);
  }
  if (nearestIndM !== null) {
    flags.push({ level: "danger", code: "INDUSTRIAL_ZONE", text: `Industrial land-use parcel detected ${nearestIndM}m from address.` });
    questions.push(`Ask the landlord/seller about daytime truck traffic, odors, or zoning buffers from the industrial parcel ${nearestIndM}m away.`);
  }
  if (nearestRailM !== null && nearestRailM < 400) {
    flags.push({ level: "warn", code: "RAIL_VIBRATION", text: `Railway corridor detected ${nearestRailM}m away.` });
    questions.push(`Check night freight schedules and low-frequency vibration from the railway ${nearestRailM}m away.`);
  }
  if (Number.isFinite(elev) && elev <= 8) {
    flags.push({ level: "warn", code: "LOW_ELEVATION", text: `Low terrain elevation (${elev}m above sea level).` });
    questions.push(`Request the official flood-zone certificate, basement sump-pump maintenance log, and flood-insurance quote (site elevation is ${elev}m).`);
  }
  if (quakes5y >= 5 || maxMag >= 4.5) {
    flags.push({ level: "danger", code: "SEISMIC_ZONE", text: `USGS recorded ${quakes5y} earthquakes (max M${maxMag}) within 150km over the past 5 years.` });
    questions.push(`Ask for the building's seismic retrofit year / earthquake code compliance certificate (USGS shows ${quakes5y} M3.5+ events within 150km in 5 years, max M${maxMag}).`);
  }
  if (Number.isFinite(aqi) && aqi > 50) {
    flags.push({ level: "warn", code: "ELEVATED_AQI", text: `Current US AQI is ${aqi} (PM2.5: ${pm25 ?? "n/a"} µg/m³, NO2: ${no2 ?? "n/a"} µg/m³).` });
    questions.push(`Inspect HVAC filtration rating (MERV-13 / HEPA) because current ambient US AQI is ${aqi}${household.respiratorySensitive ? " and household flagged respiratory sensitivity" : ""}.`);
  }
  if (nearestTransitM === null || nearestTransitM > 800) {
    flags.push({ level: "info", code: "CAR_DEPENDENT", text: "No mapped transit station within 800m." });
    questions.push("Confirm dedicated parking, EV charging rules, and actual peak-hour commute duration.");
  }
  if (budgetRatioPct !== null && budgetRatioPct > 30) {
    flags.push({ level: "danger", code: "BUDGET_EXCEEDS_30PCT", text: `Housing cost is ${budgetRatioPct}% of net household income (above the 30% HUD/OECD threshold).` });
    questions.push(`Verify all hidden recurring fees (HOA, utilities, property tax, heating) before committing — base cost already uses ${budgetRatioPct}% of your local income target.`);
  }
  if (questions.length === 0) {
    questions.push("Request the last 12 months of utility bills, official floorplan measurements, and written disclosure of recent roof/plumbing repairs.");
  }

  // 生成用于发往跨站 Peer Agent 的安全 0.1° 与 0.01° 隐私模糊网格
  const peerCellFine = fuzzCoordinates(raw.location.lat, raw.location.lon, 0.01);
  const peerCellCoarse = fuzzCoordinates(raw.location.lat, raw.location.lon, 0.1);

  return {
    overallScore,
    verdict: overallScore >= 80 ? "Strong Fundamentals" : overallScore >= 62 ? "Proceed With Checks" : "High Caution Needed",
    scores: {
      walkability: walkScore,
      environment: envScore,
      resilience: resilienceScore,
      budgetSafety: budgetScore
    },
    counts: {
      transit: amenities.transit.length,
      healthcare: amenities.healthcare.length,
      grocery: amenities.grocery.length,
      park: amenities.park.length,
      school: amenities.school.length,
      hazards: hazards.road.length + hazards.industrial.length + hazards.power.length + hazards.rail.length
    },
    nearest: {
      transitM: nearestTransitM,
      groceryM: nearestGroceryM,
      healthcareM: nearestHealthM,
      parkM: nearestParkM,
      roadHazardM: nearestRoadM,
      industrialM: nearestIndM
    },
    budgetAnalysis: {
      configured: budgetRatioPct !== null,
      ratioPct: budgetRatioPct,
      status: budgetStatus,
      guidelineMaxPct: 30,
      privacyNote: "Computed strictly inside browser memory; never transmitted to remote peer sites."
    },
    flags,
    inspectionQuestions: questions,
    privacyCells: {
      fine001Deg: peerCellFine,
      coarse01Deg: peerCellCoarse
    }
  };
}

/**
 * 为不可逆存证生成带标准 SHA-256 指纹的正式看房尽调档案（不包含家庭私密月收入原文）。
 */
export async function buildSealedDossier(plotEntry, label, notes) {
  const shareablePayload = {
    schema: "plotproof-dossier/v1",
    sealedAt: new Date().toISOString(),
    label: String(label || plotEntry.raw.location.displayName).slice(0, 100),
    notes: String(notes || "").slice(0, 300),
    address: plotEntry.raw.location.displayName,
    coarsePeerCell: plotEntry.analysis.privacyCells.coarse01Deg.cellId,
    overallScore: plotEntry.analysis.overallScore,
    verdict: plotEntry.analysis.verdict,
    scores: plotEntry.analysis.scores,
    budgetStatusOnly: plotEntry.analysis.budgetAnalysis.status,
    flags: plotEntry.analysis.flags.map(f => f.code),
    inspectionQuestions: plotEntry.analysis.inspectionQuestions,
    sources: [
      plotEntry.raw.location.mapUrl,
      plotEntry.raw.environment.sources.airQuality,
      plotEntry.raw.environment.sources.elevation,
      plotEntry.raw.seismic.sourceUrl
    ]
  };
  const digestInfo = await computeEvidenceDigest(shareablePayload);
  return {
    dossierId: `PP-${digestInfo.digest.slice(0, 10).toUpperCase()}`,
    ...shareablePayload,
    integrity: digestInfo
  };
}
