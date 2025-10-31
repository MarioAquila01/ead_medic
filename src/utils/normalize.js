// src/utils/normalize.js

/**
 * Valida e normaliza um número de telefone para o formato brasileiro de WhatsApp (sem DDI).
 * Retorna um objeto com o status da validação e o número normalizado.
 * @param {string | number} telefone - O número de telefone a ser validado.
 * @returns {{isValid: boolean, status: string, number: string}}
 */
export function validateAndNormalizeBR(telefone) {
  if (telefone === null || telefone === undefined || telefone === "") {
    return { isValid: false, status: "Vazio/Nulo", number: "" };
  }

  // 1. Converte para string e remove caracteres não numéricos
  let numeros = String(telefone).replace(/\D/g, "");

  // 2. Verifica se sobrou algum número
  if (!numeros) {
    return { isValid: false, status: "Conteúdo Inválido (sem dígitos)", number: numeros };
  }

  // 3. Verifica e corrige o código do país (55)
  if (numeros.startsWith("55") && numeros.length > 11) {
    numeros = numeros.slice(2);
  }

  // Remove zeros à esquerda do DDD (casos como 013, 05513)
  numeros = numeros.replace(/^0+/, "");

  // 4. Verifica o comprimento (DDD + 9 + 8 dígitos = 11 dígitos)
  if (numeros.length !== 11) {
    return { isValid: false, status: `Comprimento inválido (${numeros.length} dígitos)`, number: numeros };
  }

  // 5. Verifica se o dígito após o DDD é '9' (indicativo de celular)
  if (numeros[2] !== '9') {
    return { isValid: false, status: "Não parece celular (sem 9 após DDD)", number: numeros };
  }

  // 6. Se passou por todas as verificações
  return { isValid: true, status: "Válido", number: numeros };
}

// Funções antigas mantidas para referência, mas a nova função é a principal.
export const normalizePhone = (raw) => validateAndNormalizeBR(raw).number;
export const isValidBR = (num) => validateAndNormalizeBR(num).isValid;
''