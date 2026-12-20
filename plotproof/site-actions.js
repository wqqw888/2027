/**
 * PlotProof Site Actions 模块
 * agent-manifest.json 通过 actions.module 加载本模块，并将 actions.agentTools 暴露为 website_* 工具。
 * 所有操作均直接委托给 App.page，确保页面 UI 与多智能体遵循同一套校验和隐私边界。
 */
import { App } from "./script.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.getWorkspaceStateAction());
    actions.register(SiteActions.inspectAddressAction());
    actions.register(SiteActions.fuzzLocationPrivacyAction());
    actions.register(SiteActions.compareSavedPlotsAction());
    actions.register(SiteActions.setHouseholdProfileAction());
    actions.register(SiteActions.sealDiligenceDossierAction());
  }

  static getWorkspaceStateAction() {
    return {
      name: "get_workspace_state",
      description: "Read the current PlotProof workspace state: site facts, linked partner URLs, current workspaceVersion, active inspected address with live OSM/Open-Meteo/USGS evidence, saved plots for comparison, household budget status (ratio only), and sealed dossiers. Always call this before answering about the workspace or sealing a dossier.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false
      },
      execute: () => App.page.getState()
    };
  }

  static inspectAddressAction() {
    return {
      name: "inspect_address",
      description: "Inspect any real address, landmark, or 'lat, lon' coordinate pair worldwide using live OpenStreetMap, Open-Meteo (elevation, US AQI, PM2.5, NO2, GloFAS river flood), and USGS 5-year earthquake data. Computes deterministic walkability, environment, resilience scores, risk flags, and inspection questions.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: {
            type: "string",
            minLength: 2,
            maxLength: 200,
            description: "Street address, landmark name, preset id (mit_cambridge, davos_ch, shinjuku_tokyo, kreuzberg_berlin), or 'lat, lon'."
          }
        }
      },
      execute: args => App.page.inspectAddress(args.query)
    };
  }

  static fuzzLocationPrivacyAction() {
    return {
      name: "fuzz_location_privacy",
      description: "Run oaw-geo-guard to quantize exact coordinates into a privacy-safe coarse grid cell (0.01 or 0.1 degree) and scrub emails, phone numbers, street numbers, or local household vault secrets from an outbound draft before calling a peer agent website.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["lat", "lon"],
        properties: {
          lat: { type: "number", minimum: -90, maximum: 90, description: "Latitude in decimal degrees." },
          lon: { type: "number", minimum: -180, maximum: 180, description: "Longitude in decimal degrees." },
          precisionDeg: { type: "number", enum: [0.01, 0.05, 0.1], description: "Coarse grid cell size in degrees (default 0.1 for peer calls)." },
          outboundDraft: { type: "string", maxLength: 600, description: "Optional draft request text to scrub for PII before sending to a peer." }
        }
      },
      execute: args => App.page.fuzzLocationPrivacy(args)
    };
  }

  static compareSavedPlotsAction() {
    return {
      name: "compare_saved_plots",
      description: "Rank and compare all addresses inspected in the current browser tab by overall score, walkability, air/quietness, disaster resilience, budget status, and top risk flag.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false
      },
      execute: () => App.page.compareSavedPlots()
    };
  }

  static setHouseholdProfileAction() {
    return {
      name: "set_household_profile",
      description: "Update the visitor's browser-local private household budget and health sensitivity flags (monthlyIncomeUsd, askingHousingUsd, hasChildren, respiratorySensitive). Stored strictly in local memory and recalculates all saved plot scores. Returns the new workspaceVersion.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          monthlyIncomeUsd: { type: "number", minimum: 0, maximum: 1000000, description: "Net monthly household income in USD (kept strictly local)." },
          askingHousingUsd: { type: "number", minimum: 0, maximum: 500000, description: "Monthly rent or mortgage quote in USD." },
          hasChildren: { type: "boolean", description: "Whether household prioritizes school proximity." },
          respiratorySensitive: { type: "boolean", description: "Whether household has asthma or elevated air-quality sensitivity." }
        }
      },
      execute: args => App.page.setHouseholdProfile(args)
    };
  }

  static sealDiligenceDossierAction() {
    return {
      name: "seal_diligence_dossier",
      description: "Seal an immutable SHA-256 inspection dossier for the active or specified inspected address, recording deterministic scores, risk flags, sources, and inspection questions (excluding raw income). Call website_get_workspace_state in the same turn first to obtain the current workspaceVersion. The browser asks the visitor to confirm before sealing.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["label", "expectedVersion"],
        properties: {
          plotId: { type: "string", maxLength: 64, description: "Optional saved plot id; defaults to the currently active plot." },
          label: { type: "string", minLength: 1, maxLength: 100, description: "Short human label for this sealed dossier, e.g. 'Cambridge 2BR Apt'." },
          notes: { type: "string", maxLength: 300, description: "Optional non-PII viewing notes to include in the sealed record." },
          expectedVersion: { type: "integer", minimum: 1, description: "Latest workspaceVersion from website_get_workspace_state in this turn." }
        }
      },
      execute: args => App.page.sealDossier(args)
    };
  }
}

export const registerActions = SiteActions.registerActions;
