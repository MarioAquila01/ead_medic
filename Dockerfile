# Use uma imagem oficial do Node.js como imagem pai
FROM node:18-alpine

# Define o diretório de trabalho no contêiner
WORKDIR /app

# Copia package.json e package-lock.json para aproveitar o cache do Docker
COPY package.json ./
COPY package-lock.json ./

# Instala as dependências da aplicação
RUN npm install

# Copia o restante do código-fonte da aplicação
COPY . .

# Expõe a porta 3000 para o mundo fora deste contêiner
EXPOSE 3000

# Define o comando para iniciar a aplicação
CMD [ "npm", "start" ]