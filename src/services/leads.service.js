import fs from "fs/promises";
import path from "path";
import { normalizePhone, isValidBR } from "../utils/normalize.js";
import { readLeadsFromSheets } from "./sheets.service.js";

export async function readLeads() {
  if (String(process.env.USE_SHEETS).toLowerCase() === "true") {
    const pre = await readLeadsFromSheets();
    const valid = pre.filter(x => isValidBR(x.telefone_norm));
    const seen = new Set();
    return valid.filter(x => (seen.has(x.matchKey) ? false : (seen.add(x.matchKey), true)));
  }
  // fallback arquivo local
  const file = path.resolve(process.cwd(), "data/leads.json");
  const txt = await fs.readFile(file, "utf8");
  const arr = JSON.parse(txt);
  if (!Array.isArray(arr)) throw new Error("leads.json inválido");

  const pre = arr
    .filter(x => String(x.disparo).toLowerCase() === "sim")
    .map(x => {
      const telefone_norm = normalizePhone(x.telefone ?? x.jid ?? "");
      return { ...x, telefone_norm, matchKey: telefone_norm };
    })
    .filter(x => isValidBR(x.telefone_norm));

  const seen = new Set();
  return pre.filter(x => (seen.has(x.matchKey) ? false : (seen.add(x.matchKey), true)));
}
