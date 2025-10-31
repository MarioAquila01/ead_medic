import { readLeads } from "../services/leads.service.js";
import { verifyNumber } from "../services/verify.service.js";
import { generateMessage } from "../services/openai.service.js";
import { sendWhatsApp } from "../services/whatsapp.service.js";
import { validateAndNormalizeBR } from "../utils/normalize.js";
import { sleep } from "../utils/sleep.js";
import { updateRowInSheet } from "../services/sheets.service.js";

const DRY_RUN = String(process.env.DRY_RUN || "").toLowerCase() === "true";

async function tryUpdateSheet(canWrite, data) {
  if (!canWrite || !data.row_number) {
    return;
  }
  try {
    await updateRowInSheet(data);
  } catch (e) {
    console.warn(`[SHEETS] Falha ao atualizar linha ${data.row_number} com status '${data.status}':`, e.message);
  }
}

function getSleepTime(defaultTime = 120000) { // Padrão de 2 minutos
  const base = parseInt(process.env.SLEEP_MS, 10) || defaultTime; // Permite override via .env
  // jitter ~±20% pra evitar padrão de envio
  const jitter = Math.floor(base * 0.2);
  return base + Math.floor(Math.random() * (jitter * 2 + 1)) - jitter;
}

async function sendWithRetry(phone, msg, options = {}) {
  if (DRY_RUN) {
    return { messages: [{ id: `dryrun_${Date.now()}` }] };
  }
  let lastErr;
  for (let i = 0; i < (options.tries || 3); i++) {
    try {
      return await sendWhatsApp(phone, msg, { format: options.format });
    } catch (e) {
      lastErr = e;
      const delay = (options.baseDelay || 500) * Math.pow(2, i); // 500, 1000, 2000...
      await sleep(delay);
    }
  }
  throw lastErr || new Error("Falha ao enviar após retries");
}

let jobStatus = {
  status: "idle", // idle, running, finished, error
  startTime: null,
  endTime: null,
  totalLeads: 0,
  processedCount: 0,
  results: [],
  error: null,
};

export function getStatusHandler(_req, res) {
  return res.json(jobStatus);
}

export function dispararHandler(_req, res) {
  if (jobStatus.status === "running") {
    return res.status(409).json({
      ok: false,
      message: "Um processo de disparo já está em andamento.",
      status: jobStatus,
    });
  }

  if (DRY_RUN) {
    console.log("💧 MODO DRY_RUN ATIVADO. Nenhuma mensagem será enviada.");
  }

  // Inicia o processo em segundo plano e responde imediatamente.
  // Isso evita que a requisição fique "presa" esperando todos os envios.
  processarDisparosEmBackground();

  return res.status(202).json({ ok: true, message: "Processo de disparo iniciado em segundo plano. Monitore o console do servidor para o progresso." });
}

async function processarDisparosEmBackground() {
  try {
    jobStatus = { status: "running", startTime: new Date().toISOString(), totalLeads: 0, processedCount: 0, results: [], error: null, endTime: null };

    const leads = await readLeads();
    const canWrite =
      !!process.env.GOOGLE_APPLICATION_CREDENTIALS &&
      !process.env.SHEETS_PUBLISHED_CSV_URL &&
      String(process.env.USE_SHEETS).toLowerCase() === "true";

    const results = [];
    jobStatus.totalLeads = leads.length;
    const seen = new Set(); // dedupe por execução (telefone_norm)
    let consecutiveErrors = 0;
    const MAX_CONSECUTIVE_ERRORS = 10; // Interrompe após 10 erros seguidos


    for (const lead of leads) {
      jobStatus.processedCount++;
      // hardening: normaliza sempre que entrar no loop
      const validation = validateAndNormalizeBR(lead.telefone_norm || lead.telefone || "");
      const item = {
        row_number: lead.row_number ?? null,
        nome_empresa: lead.nome_empresa ?? null,
        telefone_norm: validation.number,
        status: "pending",
      };

      try {
        if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
          item.status = "skip_circuit_breaker";
          results.push(item);
          continue;
        }
        // dedupe por run
        if (seen.has(validation.number)) {
          item.status = "skip_duplicate_in_run";
          results.push(item);
          await tryUpdateSheet(canWrite, { ...item, disparo: "falhou", status: "duplicado na execução" });
          continue;
        }
        seen.add(validation.number);

        if (!validation.isValid) {
          item.status = "skip_invalid_phone";
          results.push(item);
          await tryUpdateSheet(canWrite, { ...item, disparo: "falhou", status: `Telefone Inválido: ${validation.status}` });
          continue;
        }

        const ver = await verifyNumber(validation.number);
        if (!ver.exists) {
          item.status = "skip_not_whatsapp";
          results.push({ ...item, verify: ver.raw ?? null });
          await tryUpdateSheet(canWrite, { ...item, disparo: "falhou", status: "não é whatsapp" });
          continue;
        }

        const msg = (await generateMessage(lead, ver))?.toString().trim() || "";
        if (!msg) {
          item.status = "skip_empty_message";
          results.push(item);
          await tryUpdateSheet(canWrite, { ...item, disparo: "falhou", status: "mensagem vazia" });
          continue;
        }

        const wa = await sendWithRetry(validation.number, msg, { format: ver.format });

        item.status = "sent";
        item.message_id = wa?.messages?.[0]?.id ?? null;
        item.jid = ver.jid ?? null;
        item.msg_preview = msg.slice(0, 120);
        results.push(item);

        await tryUpdateSheet(canWrite, {
          ...item,
          disparo: DRY_RUN ? "simulado" : "ok",
          status: DRY_RUN ? "simulado" : "ok",
          mensagem: msg,
          enviado_em: new Date().toISOString(),
        });

        consecutiveErrors = 0; // Reseta o contador de erros no sucesso
        console.log(`[SUCCESS] Mensagem enviada para ${validation.number}.`);
      } catch (err) {
        consecutiveErrors++;
        const errorMessage = (err.message || "Erro desconhecido").slice(0, 240);
        console.error(`[ERROR] Falha ao processar lead ${lead.nome_empresa || lead.telefone_norm}: ${errorMessage}`);
        results.push({ ...item, status: "error", error: errorMessage });
        await tryUpdateSheet(canWrite, {
          ...item,
          status: "erro",
          mensagem: errorMessage,
        });
        if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
          console.error(`[CRITICAL] Circuit Breaker ativado após ${MAX_CONSECUTIVE_ERRORS} erros consecutivos. Abortando novos envios.`);
        }
      }

      // Garante a pausa entre CADA lead, seja sucesso, falha ou pulado.
      console.log(`...Aguardando ~2 minutos para o próximo lead...`);
      await sleep(getSleepTime()); // Pausa de ~2 minutos
    }

    jobStatus.status = "finished";
    jobStatus.endTime = new Date().toISOString();
    jobStatus.results = results;
    console.log(`[FINISH] Processo de disparo concluído. Total de leads processados: ${results.length}`);
    // Aqui poderíamos notificar um webhook ou outro sistema sobre a conclusão.
  } catch (err) {
    jobStatus.status = "error";
    jobStatus.error = err.message || "Erro desconhecido";
    jobStatus.endTime = new Date().toISOString();
    console.error("[CRITICAL_BACKGROUND_ERROR] Falha ao iniciar ou ler leads para o disparo:", err);
  }
}
