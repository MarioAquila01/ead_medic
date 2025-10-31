import fetch from "node-fetch";

const CHAT_URL = "https://api.openai.com/v1/chat/completions";

export function composePrompt(lead = {}) {
  const rating  = lead.rating ?? lead["avaliação"] ?? "-";
  const reviews = lead.reviews ?? lead["avaliações"] ?? "-";

  return `Gere uma mensagem curta (350–500 caracteres) para WhatsApp.
Contexto:
- Apresente nossa equipe de forma humana (sem robô).
- Ofereça ajuda, 1 CTA final para responder neste número.
- Sem gírias e sem venda agressiva.

Dados:
Nome da empresa: ${lead.nome_empresa ?? "-"}
Telefone (normalizado): ${lead.telefone_norm || "-"}
Site: ${lead.website ?? lead.site ?? "-"}
Endereço: ${lead.endereco ?? "-"}
Rating no Google: ${rating}
Reviews no Google: ${reviews}
Especialidades: ${lead.especialidades ?? "-"}
`;
}

export function simpleFallback(lead = {}) {
  const nome = lead.nome_empresa ?? "Olá";
  return `${nome}, tudo bem? 👋 Estamos apenas realizando um teste de agente automatizado.`;
}

export async function generateMessage(lead, verify) {
  return `
Olá, tudo bem?

Você já fez parte de uma jornada com a EAD MEDIC, e agora queremos te surpreender mais uma vez!

Em 2026 teremos novos cursos e programas especiais, realizados em nosso novo Training Center, um espaço totalmente pensado para experiências práticas e imersivas.

Quer saber quais são os cursos?
`.trim();
}
