# Один образ: собранный клиент отдаётся тем же процессом, что держит сокеты.
FROM node:22-alpine

WORKDIR /app

# Сначала манифесты — слой с зависимостями кэшируется между сборками.
COPY package.json package-lock.json* ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY client/package.json ./client/
RUN npm install --no-audit --no-fund

COPY . .

RUN npm run build

# Снапшоты и автосохранение пишутся сюда; на облаке том эфемерный,
# поэтому важные состояния выгружаются через админ-панель.
RUN mkdir -p /app/data/snapshots

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

CMD ["npm", "start"]
