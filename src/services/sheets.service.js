import { google } from "googleapis";
import fetch from "node-fetch";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { normalizePhone, isValidBR } from "../utils/normalize.js";

/** Converte linhas (matriz) em objetos com chaves úteis */
function rowsToObjects(rows) {
  if (!rows || rows.length === 0) return [];
  const [header, ...data] = rows;
  const keys = header.map(h => String(h || "").trim().toLowerCase());

  return data.map((row, idx) => {
    const obj = {};
    keys.forEach((k, i) => (obj[k] = row[i]));
    return {
      row_number: obj.row_number ?? obj["número_da_linha"] ?? (idx + 2),
      nome_empresa: obj.nome_empresa ?? obj["nome da empresa"] ?? obj.empresa ?? "",
      telefone: obj.telefone ?? obj.whatsapp ?? obj.jid ?? "",
      endereco: obj.endereco ?? obj.endereço ?? "",
      website: obj.website ?? obj.site ?? "",
      rating: obj.rating ?? obj["avaliação"] ?? "",
      reviews: obj.reviews ?? obj["avaliações"] ?? "",
      especialidades: obj.especialidades ?? "",
      mensagem: obj.mensagem ?? "",
      disparo: obj.disparo ?? ""
    };
  });
}

/** Lê via “Publicar na Web” (CSV ou ODS) */
async function readFromPublished(url) {
  const res = await fetch(url);
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Published fetch HTTP ${res.status} - ${txt.slice(0,300)}`);
  }

  const ct = (res.headers.get("content-type") || "").toLowerCase();
  // CSV
  if (url.includes("output=csv") || ct.includes("text/csv")) {
    const csvText = await res.text();
    const parsed = Papa.parse(csvText, { skipEmptyLines: true });
    return parsed.data; // matriz
  }

  // ODS (ou outro binário)
  const buf = Buffer.from(await res.arrayBuffer());
  const wb = XLSX.read(buf, { type: "buffer" });
  const sheetName = wb.SheetNames[0];
  const aoa = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, blankrows: false });
  return aoa;
}

/** Lê via Service Account (privado) */
async function readWithServiceAccount(spreadsheetId, range) {
  const keyFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!keyFile) return [];
  const auth = new google.auth.GoogleAuth({
    keyFile,
    scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
  });
  const sheets = google.sheets({ version: "v4", auth });
  const res = await sheets.spreadsheets.values.get({ spreadsheetId, range });
  return res.data.values ?? [];
}

/** Lê via API Key (planilha pública) */
async function readWithApiKey(spreadsheetId, range) {
  const key = process.env.GOOGLE_API_KEY;
  const url =
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}` +
    `/values/${encodeURIComponent(range)}?key=${encodeURIComponent(key)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Sheets API (API key) HTTP ${res.status} - ${await res.text()}`);
  const j = await res.json();
  return j.values ?? [];
}

/** Entrada principal */
export async function readLeadsFromSheets() {
  // 1) Prioriza aba publicada (CSV/ODS)
  if (process.env.SHEETS_PUBLISHED_CSV_URL) {
    const rows = await readFromPublished(process.env.SHEETS_PUBLISHED_CSV_URL);
    return normalizeAndFilter(rows);
  }

  // 2) Tenta Service Account (se configurada)
  const spreadsheetId = process.env.SHEETS_ID;
  const range = process.env.SHEETS_RANGE || "Planilha1!A1:Z999";

  if (!spreadsheetId) {
    throw new Error("A variável de ambiente SHEETS_ID é obrigatória para ler da planilha.");
  }

  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {    
    const rows = await readWithServiceAccount(spreadsheetId, range);
    return normalizeAndFilter(rows);
  }

  // 3) Tenta API Key (planilha pública)
  if (process.env.GOOGLE_API_KEY) {
    const rows = await readWithApiKey(spreadsheetId, range);
    return normalizeAndFilter(rows);
  }

  throw new Error("Nenhuma fonte configurada (SHEETS_PUBLISHED_CSV_URL, Service Account ou GOOGLE_API_KEY).");
}

function isYes(v) {
  const s = String(v || "").trim().toLowerCase();
  return s === "sim" || s === "yes" || s === "y" || s === "1" || s === "true";
}

function normalizeAndFilter(rows) {
  const objs = rowsToObjects(rows);
  // mapeia + valida
  const mapped = objs.map(x => {
    const telefone_norm = normalizePhone(x.telefone);
    return {
      ...x,
      telefone_norm,
      matchKey: telefone_norm,
      _valid: isValidBR(telefone_norm),
      _disparo: isYes(x.disparo),
    };
  });
  // filtra apenas “sim” e BR válido
  const filtered = mapped.filter(x => x._disparo && x._valid);
  // dedupe por matchKey (fica o primeiro)
  const seen = new Set();
  const deduped = [];
  for (const x of filtered) {
    if (!x.matchKey || seen.has(x.matchKey)) continue;
    seen.add(x.matchKey);
    deduped.push(x);
  }
  return deduped.map(({ _valid, _disparo, ...x }) => x);
}

export async function updateRowInSheet(updates = {}) {
  const keyFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  const spreadsheetId = process.env.SHEETS_ID;
  const sheetName = (process.env.SHEETS_RANGE || "Planilha1").split("!")[0];
  const rowNumber = updates.row_number;

  if (!keyFile || !spreadsheetId || !rowNumber) {
    return { ok: false, skipped: true, reason: "missing_config_for_write", updates };
  }

  const auth = new google.auth.GoogleAuth({
    keyFile,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  const sheets = google.sheets({ version: "v4", auth });

  // 1. Obter cabeçalho para mapear `updates` para índices de coluna
  const headerRes = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${sheetName}!1:1`,
  });
  const header = headerRes.data.values?.[0]?.map(h => String(h).trim().toLowerCase()) || [];
  
  // 2. Montar os dados da linha na ordem correta
  const values = header.map(key => updates[key] ?? "");

  // 3. Atualizar a linha (suporte a colunas > Z)
  const lastCol = a1ColumnLabel(header.length);
  const range = `${sheetName}!A${rowNumber}:${lastCol}${rowNumber}`;
  const result = await sheets.spreadsheets.values.update({
    spreadsheetId,
    range,
    valueInputOption: "USER_ENTERED",
    resource: { values: [values] },
  });

  return { ok: true, response: result.data, updates };
}

// ex.: 1->A, 26->Z, 27->AA, 52->AZ, 53->BA...
function a1ColumnLabel(n) {
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}
