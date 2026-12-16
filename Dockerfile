FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src

ENV NODE_ENV=production
EXPOSE 3000
USER node

# --expose-gc lets /metrics/memory?gc=true force a collection during load tests.
CMD ["node", "--expose-gc", "src/server.js"]
