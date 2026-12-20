# PlotProof — Before You Sign the Lease or Deed

> **Open Agentic Web Challenge (MVP Profile 0.3)** · Zero-key deterministic due-diligence workbench + 3-agent browser-native Neuro SAN network + open-source `oaw-geo-guard` privacy kit + public CORS peer bridge.

**Live Open Agentic Website:** `https://wqqw888.github.io/2027/plotproof/`  
**Agent Manifest:** `https://wqqw888.github.io/2027/plotproof/agent-manifest.json`  
**Published Network:** `https://wqqw888.github.io/2027/plotproof/plotproof_desk.network.json`

---

## Why PlotProof Needs the Open Agentic Web

Renting an apartment or buying a home is one of the largest financial commitments most people ever make — yet the information landscape is heavily asymmetric:

1. **Brokers hide local negatives**: arterial road noise, industrial zoning, low-elevation floodplains, elevated NO₂ / PM2.5, or recent regional seismic history rarely appear in glossy listings.
2. **Centralized property portals harvest private financial limits**: telling a centralized AI portal your maximum monthly income, rent ceiling, or family asthma sensitivity exposes sensitive household data to brokers and advertisers.
3. **Cross-site questions require privacy boundaries**: checking multi-hazard emergency preparedness or understanding a confusing lease clause should be delegated to independent specialist agentic websites **without leaking exact street numbers or monthly income**.

**PlotProof solves all three directly in the visitor's browser:**
- **Code Decides, Model Explains**: Live public CORS datasets (**OpenStreetMap Nominatim / Photon / Overpass**, **Open-Meteo Elevation / Air Quality / GloFAS Flood**, and **USGS Earthquake API**) power deterministic 4-pillar scoring, an interactive **1 km polar survey radar (SVG)**, and evidence-backed viewing questions — usable immediately with **zero AI key required**.
- **Browser-Local Private Household Vault**: Net monthly income, asking rent/mortgage, and health sensitivity flags stay strictly in local browser memory to evaluate the HUD/OECD 30% housing-cost rule.
- **3-Agent Browser-Native Network (BYOK / Mozilla Otari / OpenRouter)**:
  - `plotproof_concierge` (front agent) — coordinates inspections, CRUSE visual summaries, and consent-gated cross-site peer calls.
  - `location_evidence_analyst` — read-only geospatial & environmental specialist for multi-address inspection and side-by-side ranking.
  - `dossier_seal_clerk` — handles local household profile updates and optimistic-version-locked irreversible SHA-256 dossier sealing.
- **Live Cross-Site Interoperability (Both Directions)**:
  - **Outbound (with visitor Consent Cards)**: calls [QuakeShield Desk](https://ngominhtam1998.github.io/quakeshield-desk/) using **only** a privacy-fuzzed `0.1°` grid cell, and [Plainly](https://sainath998.github.io/plainly-agent/) for plain-language lease clause explanations (zero PII).
  - **Inbound (`callerOrigins: ["*"]`)**: exposes three public read-only actions via `bridge/bridge-actions.js` (`get_workspace_state`, `inspect_address`, `fuzz_location_privacy`) so any travel, housing, relocation, or insurance agentic site on the web can query PlotProof directly.

---

## Open-Source Community Contribution: `kit/oaw-geo-guard.js`

Built and shared under the **MIT License** with zero external dependencies for any Open Agentic Website that touches user locations:

- `fuzzCoordinates(lat, lon, precisionDeg)` — quantizes exact coordinates into coarse `0.01°` or `0.1°` grid cells before peer hand-off.
- `scrubOutboundRequest(text, localSecrets)` — deterministic client-side PII firewall redacting street numbers, emails, phone numbers, and local vault secrets before Consent Card prompts leave the tab.
- `computeEvidenceDigest(payload)` — canonical-JSON Web Crypto `SHA-256` fingerprinting for tamper-evident inspection dossiers.
- `<plotproof-geo-badge>` — drop-in Web Component displaying the visitor's active coarse peer cell.

See [`kit/README.md`](kit/README.md) for copy-paste integration examples.

---

## Architecture & Site Actions

| Action Name | Effect | Exposed on Bridge (`*`) | Purpose |
| :--- | :---: | :---: | :--- |
| `get_workspace_state` | `read` | Yes (public facts only) | Returns site facts, linked peer URLs, current `workspaceVersion`, active plot, and saved plots. |
| `inspect_address` | `read` | Yes | Live geocoding + 1 km OSM Overpass + Open-Meteo + USGS telemetry & deterministic scoring. |
| `fuzz_location_privacy` | `read` | Yes | Runs `oaw-geo-guard` coordinate quantization and outbound PII scrubbing. |
| `compare_saved_plots` | `read` | No (tab-local) | Ranks all addresses inspected in the current browser tab. |
| `set_household_profile` | `write` | No (browser-local vault) | Updates local income/rent/health flags and recalculates scores; increments `workspaceVersion`. |
| `seal_diligence_dossier` | `irreversible` | No (explicit dialog) | Requires fresh `expectedVersion` + explicit browser confirmation dialog; locks SHA-256 dossier (raw income excluded). |

---

## Local Verification & Stage 1 Conformance

Requires **Node.js 22+** and Chrome/Chromium:

```shell
# 1. Validate HOCON -> .network.json, discovery files, and bridge manifest
node <agentic-web>/skills/agentify-website/scripts/build_network.mjs plotproof_desk.hocon --manifest agent-manifest.json --check

# 2. Run unit tests (oaw-geo-guard, analyzer, optimistic locks, bridge scope)
node --test "tests/*.test.mjs"

# 3. Serve locally with CORS headers
node <agentic-web>/skills/agentify-website/scripts/serve_site.mjs . --port 8788 --open-as 127.0.0.1

# 4. Run official Stage 1 Conformance Check (same checker judges run)
node <agentic-web>/conformance/check_site.mjs http://127.0.0.1:8788/ --local-site --scripted-only
```

---

## Data Sources & Disclaimer

- **OpenStreetMap** (Nominatim / Overpass, ODbL) & **Komoot Photon**
- **Open-Meteo** (Elevation, Air Quality, GloFAS Flood, CC-BY 4.0)
- **USGS Earthquake Hazards Program** (Public Domain)

PlotProof is an informational due-diligence aid powered by open public datasets. It does not replace official legal title searches, structural inspections, or binding real estate appraisals.
