FROM node:20-alpine AS deps
WORKDIR /app

RUN apk add --no-cache git python3 make g++

COPY package.json package-lock.json* .npmrc ./
RUN npm ci

FROM node:20-alpine
WORKDIR /app

RUN apk add --no-cache git

COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json* .npmrc ./
COPY . .

RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

EXPOSE 3000

CMD ["npx", "tsx", "server.ts"]
