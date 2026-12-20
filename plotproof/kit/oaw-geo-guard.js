/**
 * oaw-geo-guard v1.0.0 (MIT License)
 * 开源可复用 Open Agentic Web 地理隐私模糊化与跨站出站脱敏组件
 *
 * 解决的核心社区痛点：
 * 当一个网站的多智能体需要询问外部合作伙伴（如灾害预警、通勤或搬家 Agent）时，
 * 直接发送用户的精确家庭住址、门牌号、收入预算会造成严重隐私泄露。
 * 本零依赖 ES Module 在浏览器端提供：
 * 1. 确定性网格地理模糊化（将精确坐标量化到粗粒度网格中心，默认 0.01° ≈ 1.1km 或 0.1° ≈ 11km）
 * 2. 跨站出站文本 PII / 门牌 / 财务敏感词防火墙
 * 3. 标准 Web Crypto SHA-256 可复现证据摘要生成
 * 4. 可直接嵌入任何网站的 <plotproof-geo-badge> Web Component
 */

/**
 * 将精确经纬度模糊化到固定网格中心点，用于安全发送给外部 Peer Agent。
 * @param {number} lat 纬度 (-90 ~ 90)
 * @param {number} lon 经度 (-180 ~ 180)
 * @param {number} precisionDeg 网格精度（度），0.01 ≈ 1.1km，0.1 ≈ 11km
 */
export function fuzzCoordinates(lat, lon, precisionDeg = 0.01) {
  const latNum = Number(lat);
  const lonNum = Number(lon);
  const step = Number(precisionDeg) > 0 ? Number(precisionDeg) : 0.01;
  if (!Number.isFinite(latNum) || !Number.isFinite(lonNum) || latNum < -90 || latNum > 90 || lonNum < -180 || lonNum > 180) {
    return { ok: false, reason: "Coordinates must be valid latitude (-90..90) and longitude (-180..180)." };
  }
  const decimals = Math.max(1, Math.min(4, Math.ceil(-Math.log10(step)) + 1));
  const fuzzedLat = Number((Math.floor(latNum / step) * step + step / 2).toFixed(decimals));
  const fuzzedLon = Number((Math.floor(lonNum / step) * step + step / 2).toFixed(decimals));
  const cellRadiusKm = Number(((step * 111.32) / 2).toFixed(2));
  const cellId = `CELL_${step}deg_${fuzzedLat >= 0 ? "N" : "S"}${Math.abs(fuzzedLat)}_${fuzzedLon >= 0 ? "E" : "W"}${Math.abs(fuzzedLon)}`;

  return {
    ok: true,
    precisionDeg: step,
    fuzzedLat,
    fuzzedLon,
    cellRadiusKm,
    cellId,
    safePromptPhrase: `coarse ${step}-degree grid cell (${fuzzedLat}, ${fuzzedLon}, approx ±${cellRadiusKm} km)`
  };
}

/**
 * 扫描并脱敏准备发往跨站 Peer Agent 的请求文本，拦截邮箱、电话、门牌号及用户本地私密词。
 * @param {string} outboundText 拟出站请求文本
 * @param {string[]} localSecrets 用户本地私密值（例如精确街道门牌、收入金额、姓名）
 */
export function scrubOutboundRequest(outboundText, localSecrets = []) {
  let text = String(outboundText || "");
  const redactedKinds = [];

  // 1. 拦截邮箱
  if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text)) {
    text = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]");
    redactedKinds.push("email");
  }
  // 2. 拦截电话号码
  if (/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}/.test(text)) {
    text = text.replace(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}/g, "[REDACTED_PHONE]");
    redactedKinds.push("phone");
  }
  // 3. 拦截精确门牌号+街道格式 (如 "75 Amherst St, Apt 4B")
  if (/\b\d{1,5}\s+[A-Z][a-zA-Z0-9.\s]{2,24}\s+(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Ln|Lane|Dr|Drive|Way|Ct|Court|Pl|Place)\b/gi.test(text)) {
    text = text.replace(/\b\d{1,5}\s+[A-Z][a-zA-Z0-9.\s]{2,24}\s+(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Ln|Lane|Dr|Drive|Way|Ct|Court|Pl|Place)\b/gi, "[COARSE_AREA_ONLY]");
    redactedKinds.push("street_address");
  }
  // 4. 拦截显式传入的本地隐私值（月收入、预算上限、姓名等）
  for (const secret of (localSecrets || [])) {
    const clean = String(secret || "").trim();
    if (clean.length >= 3 && text.toLowerCase().includes(clean.toLowerCase())) {
      const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      text = text.replace(new RegExp(escaped, "gi"), "[LOCAL_VAULT_REDACTED]");
      redactedKinds.push("local_vault_secret");
    }
  }

  return {
    cleanText: text,
    hadRedactions: redactedKinds.length > 0,
    redactedKinds: [...new Set(redactedKinds)]
  };
}

/**
 * 确定性键排序 JSON 序列化并计算标准 SHA-256 十六进制指纹。
 */
export function canonicalJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  const keys = Object.keys(value).sort();
  return "{" + keys.map(k => JSON.stringify(k) + ":" + canonicalJson(value[k])).join(",") + "}";
}

export async function computeEvidenceDigest(payload) {
  const canonical = canonicalJson(payload);
  const bytes = new TextEncoder().encode(canonical);
  if (globalThis.crypto && globalThis.crypto.subtle) {
    const hashBuf = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    const hex = Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, "0")).join("");
    return { algorithm: "SHA-256", digest: hex, canonicalLength: bytes.length };
  }
  // 极端非安全上下文同步回退（仅做结构校验用）
  let h = 2166136261;
  for (const b of bytes) { h ^= b; h = Math.imul(h, 16777619); }
  return { algorithm: "FNV1a-fallback", digest: (h >>> 0).toString(16).padStart(8, "0"), canonicalLength: bytes.length };
}

/**
 * 可嵌入任何 Open Agentic Website 的零依赖隐私地理网格徽章组件：
 * <plotproof-geo-badge lat="42.3604" lon="-71.0873" precision="0.1"></plotproof-geo-badge>
 */
if (typeof HTMLElement !== "undefined" && typeof customElements !== "undefined" && !customElements.get("plotproof-geo-badge")) {
  class PlotProofGeoBadge extends HTMLElement {
    static get observedAttributes() { return ["lat", "lon", "precision"]; }
    connectedCallback() { this.render(); }
    attributeChangedCallback() { this.render(); }
    render() {
      const lat = parseFloat(this.getAttribute("lat") || "42.3604");
      const lon = parseFloat(this.getAttribute("lon") || "-71.0873");
      const precision = parseFloat(this.getAttribute("precision") || "0.1");
      const f = fuzzCoordinates(lat, lon, precision);
      const root = this.shadowRoot || this.attachShadow({ mode: "open" });
      root.innerHTML = `
        <style>
          .pill {
            display: inline-flex; align-items: center; gap: 8px;
            font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
            font-size: 12px; padding: 6px 12px; border-radius: 999px;
            background: #eef5f0; color: #123524; border: 1px solid #b7d3c2;
          }
          .dot { width: 8px; height: 8px; border-radius: 50%; background: #1e7e4d; flex-shrink: 0; }
        </style>
        <span class="pill" title="Exact street address stays in browser; peer agents receive only this coarse cell">
          <span class="dot"></span>
          <span>${f.ok ? `Peer Cell: ${f.fuzzedLat}, ${f.fuzzedLon} (±${f.cellRadiusKm}km)` : "Invalid coordinates"}</span>
        </span>`;
    }
  }
  customElements.define("plotproof-geo-badge", PlotProofGeoBadge);
}
