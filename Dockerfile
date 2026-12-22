FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci
COPY tsconfig.base.json ./
COPY shared/ shared/
COPY client/ client/
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --omit=dev --workspace=server && npm cache clean --force
# Node strips the types at run time, so the sources are what runs.
COPY shared/src/ shared/src/
COPY server/src/ server/src/
COPY --from=build /app/client/dist/ client/dist/
USER node
EXPOSE 8080
# Exec form keeps node as PID 1, so it receives SIGTERM.
CMD ["node", "server/src/index.ts"]
