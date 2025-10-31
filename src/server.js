// src/server.js
import 'dotenv/config';
import express from "express";

import disparoRoutes from "./routes/disparo.routes.js";
import errorMiddleware from "./middlewares/error.js";
import { debugOpenAI } from "./controllers/debug.controller.js";

// (opcional) debug helpers
import { readLeads } from "./services/leads.service.js";
import fetch from "node-fetch";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { google } from "googleapis";

const app = express();
app.use(express.json());

app.get("/debug/openai", debugOpenAI);

// --- rotas de debug (depois de criar o app) ---
app.get("/", (_req, res) => res.send("OK - API 321 está no ar"));

app.get("/debug/env", (_req, res) => {
  res.json({
    USE_SHEETS: process.env.USE_SHEETS,
    SHEETS_ID: process.env.SHEETS_ID ? "ok" : "missing",
    SHEETS_RANGE: process.env.SHEETS_RANGE,
    GOOGLE_APPLICATION_CREDENTIALS: process.env.GOOGLE_APPLICATION_CREDENTIALS ? "ok" : "missing",
    VERIFY_API_URL: process.env.VERIFY_API_URL,
    VERIFY_API_METHOD: process.env.VERIFY_API_METHOD,
    VERIFY_API_KEY: process.env.VERIFY_API_KEY ? "set" : "missing",
    OPENAI_MODEL: process.env.OPENAI_MODEL,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY ? "set" : "missing",
    WHATSAPP_TOKEN: process.env.WHATSAPP_TOKEN ? "set" : "missing",
    WHATSAPP_PHONE_ID: process.env.WHATSAPP_PHONE_ID ? "set" : "missing",
  });
});

app.get("/debug/sheets-raw", async (_req, res) => {
  try {
    // 1) Published URL (CSV/ODS) — PRIORIDADE
    if (process.env.SHEETS_PUBLISHED_CSV_URL) {
      const url = process.env.SHEETS_PUBLISHED_CSV_URL;
      const r = await fetch(url);
      if (!r.ok) return res.status(r.status).json({ error: await r.text() });

      const ct = (r.headers.get("content-type") || "").toLowerCase();
      if (url.includes("output=csv") || ct.includes("text/csv")) {
        const csv = await r.text();
        const parsed = Papa.parse(csv, { skipEmptyLines: true });
        const rows = parsed.data || [];
        return res.json({
          mode: "published_csv",
          rowsCount: rows.length,
          header: rows[0] || [],
          sample1: rows[1] || [],
          sample2: rows[2] || []
        });
      }
      const buf = Buffer.from(await r.arrayBuffer());
      const wb = XLSX.read(buf, { type: "buffer" });
      const sheetName = wb.SheetNames[0];
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, blankrows: false });
      return res.json({
        mode: "published_ods",
        rowsCount: aoa.length,
        header: aoa[0] || [],
        sample1: aoa[1] || [],
        sample2: aoa[2] || []
      });
    }

    // 2) Service Account (privado)
    if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      const spreadsheetId = process.env.SHEETS_ID;
      const range = process.env.SHEETS_RANGE || "Planilha1!A1:Z999";
      const auth = new google.auth.GoogleAuth({
        keyFile: process.env.GOOGLE_APPLICATION_CREDENTIALS,
        scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
      });
      const sheets = google.sheets({ version: "v4", auth });
      const resp = await sheets.spreadsheets.values.get({ spreadsheetId, range });
      const rows = resp.data.values || [];
      return res.json({
        mode: "service_account",
        rowsCount: rows.length,
        header: rows[0] || [],
        sample1: rows[1] || [],
        sample2: rows[2] || []
      });
    }

    // 3) API Key (planilha pública)
    if (process.env.GOOGLE_API_KEY) {
      const spreadsheetId = process.env.SHEETS_ID;
      const range = process.env.SHEETS_RANGE || "Planilha1!A1:Z999";
      const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?key=${encodeURIComponent(process.env.GOOGLE_API_KEY)}`;
      const r = await fetch(url);
      const j = await r.json();
      if (!r.ok) return res.status(r.status).json({ error: j.error?.message || JSON.stringify(j) });
      const rows = j.values || [];
      return res.json({
        mode: "api_key",
        rowsCount: rows.length,
        header: rows[0] || [],
        sample1: rows[1] || [],
        sample2: rows[2] || []
      });
    }

    return res.status(400).json({ error: "Nenhuma fonte configurada (published / SA / api key)" });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/debug/leads", async (_req, res) => {
  try {
    const leads = await readLeads();
    res.json({ count: leads.length, leads });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// --- rotas principais ---
// Monta as rotas definidas em disparo.routes.js
// Ex: router.post("/disparar", ...) se torna acessível em POST /disparar
// Ex: router.get("/status", ...) se torna acessível em GET /status
app.use(disparoRoutes);

// --- middleware de erro (sempre por último) ---
app.use(errorMiddleware);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 API 321 rodando em http://localhost:${PORT}`);
});
