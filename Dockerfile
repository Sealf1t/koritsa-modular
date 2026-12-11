FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

# Сначала зависимости (кэшируются между сборками), без nodemon
COPY package*.json ./
RUN npm install --omit=dev

COPY . .
USER node

# При каждом запуске: создаём таблицы (безопасно, схема использует IF NOT EXISTS), затем стартуем сайт.
# На бесплатном Render нет консоли, поэтому миграция идёт автоматически.
EXPOSE 3000
CMD ["sh", "-c", "node src/db/migrate.js && exec node src/app.js"]
