# PIT Disparo 321

## Descrição

Este projeto é um serviço de disparo de mensagens em massa via WhatsApp, utilizando a API da OpenAI para gerar mensagens personalizadas.

## Instalação

1.  Clone o repositório.
2.  Instale as dependências com `npm install`.
3.  Renomeie o arquivo `.env.example` para `.env` e preencha as variáveis de ambiente necessárias.
4.  Inicie o servidor com `npm start` ou `npm run dev` para modo de desenvolvimento.

## Estrutura do Projeto

A estrutura do projeto segue uma organização modular para facilitar a manutenção e escalabilidade:

-   `data/`: Contém os dados brutos, como a lista de leads.
-   `logs/`: Armazena os logs da aplicação.
-   `src/`: Código-fonte da aplicação.
    -   `config/`: Módulos de configuração (variáveis de ambiente).
    -   `controllers/`: Orquestram o fluxo das requisições.
    -   `middlewares/`: Funções que atuam no ciclo de requisição/resposta.
    -   `routes/`: Definição das rotas da API.
    -   `services/`: Lógica de negócio e comunicação com APIs externas.
    -   `utils/`: Funções utilitárias.
-   `test/`: Testes da aplicação.

## Uso

Para iniciar o processo de disparo, envie uma requisição `POST` para o endpoint `/disparar`. O corpo da requisição pode variar dependendo da implementação.
