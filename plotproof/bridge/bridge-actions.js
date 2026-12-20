/**
 * PlotProof 面向全网 Open Agentic Web 开放的公共只读 Action Bridge
 * 任何外部 Agent 站点（callerOrigins: ["*"]）经访客 Consent Card 同意后，
 * 均可在隐藏 Bridge Frame 中调用 PlotProof 的三项公共只读能力：
 * 1. get_workspace_state（返回公开能力说明与预置地标，绝不含访客隐私）
 * 2. inspect_address（实时拉取全球任意真实地址的 OSM/Open-Meteo/USGS 客观尽调数据）
 * 3. fuzz_location_privacy（开源 oaw-geo-guard 隐私地理模糊化与出站 PII 脱敏）
 */
import { PRESET_LANDMARKS, inspectRealAddress } from "../core/geo_engine.js";
import { evaluatePlot } from "../core/analyzer.js";
import { fuzzCoordinates, scrubOutboundRequest } from "../kit/oaw-geo-guard.js";

class BridgeActions {
  static CALLERS = ["*"];

  static registerActions(actions) {
    actions.register(BridgeActions.getWorkspaceStateAction());
    actions.register(BridgeActions.inspectAddressAction());
    actions.register(BridgeActions.fuzzLocationPrivacyAction());
  }

  static getWorkspaceStateAction() {
    return {
      name: "get_workspace_state",
      description: "Read PlotProof's public capabilities, live open data sources (OpenStreetMap, Open-Meteo, USGS), and reference landmarks. Contains no visitor private data.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.CALLERS,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false
      },
      execute: () => ({
        today: new Date().toISOString().slice(0, 10),
        siteFacts: {
          name: "PlotProof",
          mode: "public_bridge_readonly",
          sources: ["OpenStreetMap Nominatim & Overpass", "Open-Meteo Elevation, Air Quality & GloFAS Flood", "USGS Earthquake API"],
          presets: PRESET_LANDMARKS.map(p => ({ id: p.id, label: p.label })),
          openSourceKit: "oaw-geo-guard.js"
        }
      })
    };
  }

  static inspectAddressAction() {
    return {
      name: "inspect_address",
      description: "Inspect any public address, landmark, or coordinates worldwide via live OSM, Open-Meteo, and USGS public APIs and return deterministic walkability, environment, seismic resilience scores, risk flags, and privacy-fuzzed grid cells.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.CALLERS,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: {
            type: "string",
            minLength: 2,
            maxLength: 200,
            description: "Address, landmark, preset id, or 'lat, lon'."
          }
        }
      },
      execute: async args => {
        try {
          const raw = await inspectRealAddress(args.query);
          const analysis = evaluatePlot(raw, {});
          return {
            ok: true,
            address: raw.location.displayName,
            mapUrl: raw.location.mapUrl,
            overallScore: analysis.overallScore,
            verdict: analysis.verdict,
            scores: analysis.scores,
            environment: {
              elevationM: raw.environment.elevationM,
              airQuality: raw.environment.airQuality,
              flood: raw.environment.flood
            },
            seismic: {
              count5y: raw.seismic.count5y,
              maxMag: raw.seismic.maxMag,
              nearestKm: raw.seismic.nearestKm
            },
            flags: analysis.flags,
            inspectionQuestions: analysis.inspectionQuestions,
            privacyCells: analysis.privacyCells
          };
        } catch (err) {
          return { ok: false, reason: err?.message || "Bridge inspection failed." };
        }
      }
    };
  }

  static fuzzLocationPrivacyAction() {
    return {
      name: "fuzz_location_privacy",
      description: "Quantize coordinates into a privacy-safe coarse grid cell (0.01 or 0.1 degree) and scrub PII/street numbers from an outbound peer request string using oaw-geo-guard.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.CALLERS,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["lat", "lon"],
        properties: {
          lat: { type: "number", minimum: -90, maximum: 90 },
          lon: { type: "number", minimum: -180, maximum: 180 },
          precisionDeg: { type: "number", enum: [0.01, 0.05, 0.1] },
          outboundDraft: { type: "string", maxLength: 600 }
        }
      },
      execute: args => {
        const fuzzed = fuzzCoordinates(args.lat, args.lon, args.precisionDeg ?? 0.1);
        if (!fuzzed.ok) return fuzzed;
        const scrubbed = args.outboundDraft ? scrubOutboundRequest(args.outboundDraft, []) : null;
        return { ok: true, fuzzed, scrubbed };
      }
    };
  }
}

export const registerActions = BridgeActions.registerActions;
