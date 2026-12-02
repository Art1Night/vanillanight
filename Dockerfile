FROM node:20-alpine

WORKDIR /app

COPY pay-server/package.json ./
RUN npm install --omit=dev

COPY pay-server/ ./

ENV NODE_ENV=production
ENV PORT=8000
EXPOSE 8000

CMD ["node", "server.mjs"]
