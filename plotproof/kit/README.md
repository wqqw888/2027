# `oaw-geo-guard` — Reusable Privacy Geo-Fuzzing & Outbound Firewall Kit

A zero-dependency ES module and Web Component built for the **Open Agentic Web (MVP Profile 0.3)** ecosystem.

## Why It Exists
When browser-native agent websites collaborate across origins (housing, travel, delivery, healthcare, emergency response), passing exact street numbers or personal budget limits to a remote peer leaks sensitive household PII. `oaw-geo-guard.js` enforces deterministic client-side privacy boundaries before any consent card is even shown.

## Quick Usage
```js
import { fuzzCoordinates, scrubOutboundRequest, computeEvidenceDigest } from "./oaw-geo-guard.js";

// 1. Quantize exact coordinates to a coarse 0.1° grid cell (~11 km)
const cell = fuzzCoordinates(42.3604, -71.0873, 0.1);
// => { ok: true, fuzzedLat: 42.35, fuzzedLon: -71.05, cellRadiusKm: 5.57, cellId: "CELL_0.1deg_N42.35_W71.05" }

// 2. Scrub street numbers, emails, phone numbers, and local vault secrets before peer hand-off
const safe = scrubOutboundRequest("Check 75 Amherst St for me@example.com budget 9000", ["9000"]);
// => { cleanText: "Check [COARSE_AREA_ONLY] for [REDACTED_EMAIL] budget [LOCAL_VAULT_REDACTED]", hadRedactions: true }

// 3. Generate tamper-evident SHA-256 digest in Web Crypto
const seal = await computeEvidenceDigest({ cell, verdict: "Strong Fundamentals" });
```

## Drop-in Badge Web Component
```html
<script type="module" src="./oaw-geo-guard.js"></script>
<plotproof-geo-badge lat="42.3604" lon="-71.0873" precision="0.1"></plotproof-geo-badge>
```
