import { dispararHandler } from './disparo.controller.js';

// Mock das dependências para isolar o teste do controlador
import { readLeads } from '../services/leads.service.js';
import { verifyNumber } from '../services/verify.service.js';
import { generateMessage } from '../services/openai.service.js';
import { sendWhatsApp } from '../services/whatsapp.service.js';
import { updateRowInSheet } from '../services/sheets.service.js';
import { isValidBR } from '../utils/normalize.js';
import { sleep } from '../utils/sleep.js';

// Informa ao Jest para usar as versões mockadas desses módulos
jest.mock('../services/leads.service.js');
jest.mock('../services/verify.service.js');
jest.mock('../services/openai.service.js');
jest.mock('../services/whatsapp.service.js');
jest.mock('../services/sheets.service.js');
jest.mock('../utils/normalize.js');
jest.mock('../utils/sleep.js');

describe('dispararHandler', () => {
  let mockRequest;
  let mockResponse;
  let mockNext;

  // Prepara os objetos mock de requisição e resposta antes de cada teste
  beforeEach(() => {
    jest.resetAllMocks(); // Limpa os mocks para não interferir entre os testes

    mockRequest = {};
    mockResponse = {
      json: jest.fn(), // Mock da função res.json()
    };
    mockNext = jest.fn(); // Mock da função next() para tratamento de erros

    // Configuração padrão para os mocks
    isValidBR.mockReturnValue(true);
    sleep.mockResolvedValue(); // sleep não faz nada nos testes
    updateRowInSheet.mockResolvedValue({ ok: true }); // Simula sucesso na atualização da planilha

    // Configura as variáveis de ambiente para o teste
    process.env.USE_SHEETS = 'true';
    process.env.GOOGLE_APPLICATION_CREDENTIALS = 'fake/path.json';
    process.env.SHEETS_PUBLISHED_CSV_URL = '';
  });

  it('deve processar um lead com sucesso e enviar a mensagem', async () => {
    // Arrange: Configuração do cenário de teste
    const mockLeads = [
      { row_number: 2, nome_empresa: 'Empresa Teste', telefone_norm: '11999998888' },
    ];
    readLeads.mockResolvedValue(mockLeads);
    verifyNumber.mockResolvedValue({ exists: true, jid: '5511999998888@s.whatsapp.net' });
    generateMessage.mockResolvedValue('Olá, esta é uma mensagem de teste.');
    sendWhatsApp.mockResolvedValue({ messages: [{ id: 'wamid.123' }] });

    // Act: Executa a função a ser testada
    await dispararHandler(mockRequest, mockResponse, mockNext);

    // Assert: Verificações do resultado
    expect(readLeads).toHaveBeenCalledTimes(1);
    expect(verifyNumber).toHaveBeenCalledWith('11999998888');
    expect(generateMessage).toHaveBeenCalled();
    expect(sendWhatsApp).toHaveBeenCalledWith('11999998888', 'Olá, esta é uma mensagem de teste.');
    expect(updateRowInSheet).toHaveBeenCalledWith(expect.objectContaining({
      status: 'ok',
      disparo: 'ok',
    }));
    expect(mockResponse.json).toHaveBeenCalledWith({
      ok: true,
      processed: 1,
      results: [
        expect.objectContaining({
          nome_empresa: 'Empresa Teste',
          status: 'sent',
          message_id: 'wamid.123',
        }),
      ],
    });
    expect(mockNext).not.toHaveBeenCalled();
  });

  it('deve pular um lead com número de telefone inválido', async () => {
    // Arrange
    const mockLeads = [
      { row_number: 3, nome_empresa: 'Telefone Invalido', telefone_norm: '123' },
    ];
    readLeads.mockResolvedValue(mockLeads);
    isValidBR.mockReturnValue(false); // Simula um número inválido

    // Act
    await dispararHandler(mockRequest, mockResponse, mockNext);

    // Assert
    expect(isValidBR).toHaveBeenCalledWith('123');
    expect(verifyNumber).not.toHaveBeenCalled(); // Não deve tentar verificar
    expect(sendWhatsApp).not.toHaveBeenCalled(); // Não deve tentar enviar
    expect(updateRowInSheet).toHaveBeenCalledWith(expect.objectContaining({
      status: 'telefone inválido',
    }));
    expect(mockResponse.json).toHaveBeenCalledWith({
      ok: true,
      processed: 1,
      results: [
        expect.objectContaining({
          status: 'skip_invalid_phone',
        }),
      ],
    });
  });

  it('deve pular um lead se o número não for WhatsApp', async () => {
    // Arrange
    const mockLeads = [
      { row_number: 4, nome_empresa: 'Não é WhatsApp', telefone_norm: '11987654321' },
    ];
    readLeads.mockResolvedValue(mockLeads);
    verifyNumber.mockResolvedValue({ exists: false }); // Simula número que não é WhatsApp

    // Act
    await dispararHandler(mockRequest, mockResponse, mockNext);

    // Assert
    expect(verifyNumber).toHaveBeenCalledWith('11987654321');
    expect(sendWhatsApp).not.toHaveBeenCalled();
    expect(updateRowInSheet).toHaveBeenCalledWith(expect.objectContaining({
      status: 'não é whatsapp',
    }));
    expect(mockResponse.json).toHaveBeenCalledWith({
      ok: true,
      processed: 1,
      results: [
        expect.objectContaining({
          status: 'skip_not_whatsapp',
        }),
      ],
    });
  });

  it('deve registrar um erro se o envio do WhatsApp falhar', async () => {
    // Arrange
    const mockLeads = [
      { row_number: 5, nome_empresa: 'Falha no Envio', telefone_norm: '11911112222' },
    ];
    const errorMessage = 'Erro na API do WhatsApp';
    readLeads.mockResolvedValue(mockLeads);
    verifyNumber.mockResolvedValue({ exists: true, jid: '5511911112222@s.whatsapp.net' });
    generateMessage.mockResolvedValue('Mensagem que vai falhar.');
    sendWhatsApp.mockRejectedValue(new Error(errorMessage)); // Simula falha no envio

    // Act
    await dispararHandler(mockRequest, mockResponse, mockNext);

    // Assert
    expect(sendWhatsApp).toHaveBeenCalled();
    expect(updateRowInSheet).toHaveBeenCalledWith(expect.objectContaining({
      status: 'erro',
      mensagem: errorMessage,
    }));
    expect(mockResponse.json).toHaveBeenCalledWith({
      ok: true,
      processed: 1,
      results: [
        expect.objectContaining({
          status: 'error',
          error: errorMessage,
        }),
      ],
    });
  });

  it('deve chamar o next() se a leitura dos leads falhar', async () => {
    // Arrange
    const readError = new Error('Falha ao ler a planilha');
    readLeads.mockRejectedValue(readError);

    // Act
    await dispararHandler(mockRequest, mockResponse, mockNext);

    // Assert
    expect(mockResponse.json).not.toHaveBeenCalled();
    expect(mockNext).toHaveBeenCalledWith(readError);
  });
});