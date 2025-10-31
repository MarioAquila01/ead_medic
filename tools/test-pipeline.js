// tools/test-pipeline.js
import { readLeadsFromSheets } from "../src/services/sheets.service.js";
import { verifyNumber } from "../src/services/verify.service.js";

function log(obj) {
  console.log(JSON.stringify(obj, null, 2));
}

try {
  console.log("🔍 Lendo leads da planilha (publicado CSV/ODS, SA ou API Key)...");
  const leads = await readLeadsFromSheets();
  console.log(`📄 Carregados: ${leads.length} lead(s).`);

  for (const lead of leads) {
    const num = String(lead.telefone_norm || "").trim();
    if (!num) {
      console.warn(`⚠️  Lead sem telefone_norm: linha ${lead.row_number}`);
      continue;
    }
    console.log(`\n🧠 Verificando: ${num} — ${lead.nome_empresa || "(sem nome)"}`);
    try {
      const r = await verifyNumber(num);
      log({ ok: true, row_number: lead.row_number, nome_empresa: lead.nome_empresa, ...r });
    } catch (e) {
      log({ ok: false, row_number: lead.row_number, nome_empresa: lead.nome_empresa, error: e.message });
    }
  }

  console.log("\n✅ Fim do teste.");
} catch (err) {
  console.error("❌ Erro geral no pipeline:", err?.message || err);
  process.exit(1);
}
