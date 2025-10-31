import fetch from "node-fetch";
import { normalizePhone, isValidBR } from "../utils/normalize.js";

const TIMEOUT_MS = 20000;

export async function verifyNumber(number) {
  const local = normalizePhone(number);
  if (!isValidBR(local)) {
    return { success: true, exists: false, number: local, reason: "invalid_br_format" };
  }

  async function callVerify(numToSend) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);

    try {
      // Tenta Evolution API se configurada
      const instance = process.env.VERIFY_API_INSTANCE_NAME;
      if (instance) {
        const base = (process.env.VERIFY_API_URL || "https://api.metodotia.com").replace(/\/+$/, "");
        const evoKey = process.env.VERIFY_API_KEY || "";
        const url = `${base}/chat/whatsappNumbers/${encodeURIComponent(instance)}`;
        const r = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", apikey: evoKey },
          body: JSON.stringify({ numbers: [numToSend] }),
          signal: ctrl.signal,
        });
        if (r.ok) {
          const data = await r.json().catch(() => ({}));
          const rec = Array.isArray(data) ? data[0] : data;
          return { raw: data, exists: !!rec?.exists, jid: rec?.jid ?? null, numberSent: numToSend };
        }
      }

      // Fallback para Meta Graph API
      const metaToken = process.env.WHATSAPP_TOKEN;
      const phoneId = process.env.WHATSAPP_PHONE_ID;
      if (!metaToken || !phoneId) throw new Error("Nenhuma API de verificação configurada.");

      const metaUrl = `https://graph.facebook.com/v20.0/${encodeURIComponent(phoneId)}/contacts`;
      const r2 = await fetch(metaUrl, {
        method: "POST",
        headers: { Authorization: `Bearer ${metaToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ blocking: "wait", contacts: [String(numToSend)], force_check: "true" }),
        signal: ctrl.signal,
      });
      const data = await r2.json();
      if (!r2.ok) throw new Error(`Meta contacts HTTP ${r2.status}: ${JSON.stringify(data)}`);
      const rec = Array.isArray(data?.data) ? data.data[0] : null;
      return { raw: data, exists: rec?.status === "VALID" && !!rec?.wa_id, jid: rec?.wa_id ? `${rec.wa_id}@s.whatsapp.net` : null, numberSent: numToSend };
    } catch (e) {
      console.warn(`[VERIFY] Falha ao verificar ${numToSend}: ${e.message}`);
      return { raw: { error: e.message }, exists: false, jid: null, numberSent: numToSend };
    } finally {
      clearTimeout(t);
    }
  }

  // 1) Tenta local (10/11) — nosso padrão interno
  const tryLocal = await callVerify(local);
  if (tryLocal.exists) return { success: true, exists: true, jid: tryLocal.jid, number: local, raw: tryLocal.raw, format: "local" };

  // 2) Fallback: tenta com DDI 55
  const intl = "55" + local;
  const tryIntl = await callVerify(intl);
  if (tryIntl.exists) return { success: true, exists: true, jid: tryIntl.jid, number: local, raw: tryIntl.raw, format: "intl_55" };

  // Nenhum formato confirmou
  return { success: true, exists: false, jid: tryLocal.jid || tryIntl.jid || null, number: local, raw: { local: tryLocal.raw, intl: tryIntl.raw } };
}
