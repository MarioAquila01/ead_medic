// node tools/probe-metodotia.js 11982853946 "Bearer SEU_TOKEN"   (token opcional)
import fetch from "node-fetch";
import dotenv from "dotenv";
dotenv.config();

const number = process.argv[2];
const auth   = process.argv[3] || ""; // ex: "Bearer XYZ"
if (!number) {
  console.error("Uso: node tools/probe-metodotia.js <NUMERO_BR> [\"Bearer TOKEN\"]");
  process.exit(1);
}

const base = process.env.VERIFY_API_URL?.replace(/\/+$/, "") || "https://api.metodotia.com";
console.log(`Sondando API em: ${base}`);

const headersBase = (auth ? { Authorization: auth } : {});
const body = JSON.stringify({ number });

const candidates = [
  // GET com query
  // Rotas do Evolution API
  { m: "POST", u: `${base}/chat/whatsapp-number/default`, h: { "Content-Type":"application/json" }, b: body },
  { m: "POST", u: `${base}/chat/whatsapp-number/prod`,    h: { "Content-Type":"application/json" }, b: body },
  { m: "POST", u: `${base}/chat/whatsapp-number/dev`,     h: { "Content-Type":"application/json" }, b: body },
  { m: "POST", u: `${base}/chat/check-exists/default`,   h: { "Content-Type":"application/json" }, b: body },

  { m: "GET",  u: `${base}/verify?number=${number}` },
  { m: "GET",  u: `${base}/whatsapp/verify?number=${number}` },
  { m: "GET",  u: `${base}/api/verify?number=${number}` },
  { m: "GET",  u: `${base}/v1/verify?number=${number}` },
  { m: "GET",  u: `${base}/v2/verify?number=${number}` },
  { m: "GET",  u: `${base}/v3/verify?number=${number}` },

  // GET com path param
  { m: "GET",  u: `${base}/verify/${number}` },
  { m: "GET",  u: `${base}/whatsapp/verify/${number}` },
  { m: "GET",  u: `${base}/api/verify/${number}` },
  { m: "GET",  u: `${base}/v1/verify/${number}` },
  { m: "GET",  u: `${base}/v2/verify/${number}` },
  { m: "GET",  u: `${base}/v3/verify/${number}` },

  // POST JSON
  { m: "POST", u: `${base}/verify`,                 h: { "Content-Type":"application/json" }, b: body },
  { m: "POST", u: `${base}/whatsapp/verify`,        h: { "Content-Type":"application/json" }, b: body },
  { m: "POST", u: `${base}/api/verify`,             h: { "Content-Type":"application/json" }, b: body },
  { m: "POST", u: `${base}/v1/verify`,              h: { "Content-Type":"application/json" }, b: body },
  { m: "POST", u: `${base}/v2/verify`,              h: { "Content-Type":"application/json" }, b: body },
  { m: "POST", u: `${base}/v3/verify`,              h: { "Content-Type":"application/json" }, b: body },
  { m: "POST", u: `${base}/whatsapp/verify-number`, h: { "Content-Type":"application/json" }, b: body },
  { m: "POST", u: `${base}/verify-number`,          h: { "Content-Type":"application/json" }, b: body },
  { m: "POST", u: `${base}/api/v1/verify`,          h: { "Content-Type":"application/json" }, b: body },
  { m: "POST", u: `${base}/api/v2/verify`,          h: { "Content-Type":"application/json" }, b: body },
  { m: "POST", u: `${base}/api/v3/verify`,          h: { "Content-Type":"application/json" }, b: body },
];

(async () => {
  for (const c of candidates) {
    const headers = { ...headersBase, ...(c.h||{}) };
    try {
      const r = await fetch(c.u, { method: c.m, headers, body: c.b });
      const txt = await r.text(); // evita travar se não for JSON
      const contentType = r.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const ok = r.ok && isJson ? "✅" : "❌";
      console.log(`${ok} ${c.m} ${c.u}  -> HTTP ${r.status}`);
      if (r.ok && isJson) {
        console.log("----- body -----");
        console.log(txt.slice(0, 800));
        console.log("----------------");
        break; // achou uma rota válida, para aqui
      } else if (r.status !== 404) {
        // se não for 404, já é um sinal! mostra o corpo pra aprender o formato
        console.log("hint:", txt.slice(0, 400));
      }
    } catch (e) {
      console.log(`⚠️  ${c.m} ${c.u}  -> erro: ${e.message}`);
    }
  }
})();
