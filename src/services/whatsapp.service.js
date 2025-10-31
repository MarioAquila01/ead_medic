import fetch from "node-fetch";
import { normalizePhone } from "../utils/normalize.js";

const SEND_FORMAT = (process.env.SEND_FORMAT || "INTL_55").toUpperCase();

export async function sendWhatsApp(to, message) {
  const local = normalizePhone(to);
  const finalTo = SEND_FORMAT === "INTL_55" ? `55${local}` : local;

  // Ex: https://api.metodotia.com/message/sendText/AGENTESDR
  const url = (process.env.EV_SEND_ABSOLUTE_URL || "").trim();
  const apiKey = (process.env.VERIFY_API_KEY || "").trim();

  if (!url || !apiKey) {
    throw new Error("Evolution send config missing: define EV_SEND_ABSOLUTE_URL and VERIFY_API_KEY");
  }

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": apiKey, // Evolution API requires apikey in the header
    },
    body: JSON.stringify({ number: finalTo, text: message }),
  });

  const txt = await res.text();
  if (!res.ok) {
    throw new Error(`Evolution API Error HTTP ${res.status}: ${txt.slice(0, 220)}`);
  }

  // Normalize returned ID (common Evolution API v2 patterns)
  let jsonBody;
  try { jsonBody = JSON.parse(txt); } catch { jsonBody = { raw: txt }; }
  const id =
    jsonBody?.key?.id ||
    jsonBody?.messageId ||
    jsonBody?.data?.messageId ||
    jsonBody?.messages?.[0]?.id ||
    jsonBody?.id ||
    null;
  
  return { messages: [{ id }], raw: jsonBody };
}
