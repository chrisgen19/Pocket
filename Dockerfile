# Multi-stage standalone build for Coolify (Build Pack: Dockerfile).
#
# Why a Dockerfile: the Nixpacks build wrote every Coolify build-time variable into the
# image as ARG and ENV, so BETTER_AUTH_SECRET and DATABASE_URL were recorded in the image
# config and its layer history. Only a Dockerfile we control keeps them out.
#
# SECRETS - THE ARG RULE. Exactly two ARGs may ever appear in this file, both in the build
# stage, which never ships:
#
#   DATABASE_URL                 migrate deploy runs in the build and needs the database
#   COOLIFY_BUILD_SECRETS_HASH   Coolify's keyed hash of all build-time variables, so not
#                                itself a secret
#
# Coolify passes `--build-arg KEY` for every build-time variable it holds. An ARG with a
# matching name receives the real value and records it, so a third ARG is a leak whatever
# it is named. "Inject Build Args to Dockerfile" must also stay OFF: it inserts an ARG for
# every build-time variable after every FROM, which defeats this rule.
#
# Migrations run in the build, after next build, not at container start. A failed build
# cannot migrate the database, a failed migration fails the deploy while the previous
# container keeps serving, and an unreachable database no longer restart-loops the app.
# The build reaches the database only because Coolify builds with `--network host` plus
# `--add-host` entries for its containers: `include_network_hosts_in_build` must stay ON.

FROM node:24-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1 \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
# Same pnpm as CI (.github/workflows/ci.yml): pnpm-workspace.yaml `allowBuilds` is pnpm 11's
# format.
RUN corepack enable && corepack prepare pnpm@11.17.0 --activate
WORKDIR /app

# Dependencies: only the files that decide them, so this layer survives source changes.
# postinstall runs `prisma generate`, which needs the schema and prisma.config.ts.
FROM base AS deps
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile

FROM deps AS build
ARG DATABASE_URL
# Part of the cache key of the RUN below, so changing any Coolify variable and redeploying
# re-runs the migrations instead of serving the step from the layer cache.
ARG COOLIFY_BUILD_SECRETS_HASH
# SKIP_ENV_VALIDATION: src/lib/env.ts validates the auth secrets at import and next build
# imports it. Set in this stage only, so a container missing them still fails.
ENV NODE_ENV=production \
    NEXT_OUTPUT=standalone \
    SKIP_ENV_VALIDATION=1
COPY . .
RUN pnpm run build:deploy

# Runtime: the standalone server and nothing else. No pnpm, no Prisma CLI, no secrets.
FROM node:24-bookworm-slim AS runtime
# curl and wget: Coolify injects its HTTP health check as `curl ... || wget ...` and adds
# those packages itself only for Nixpacks builds.
RUN apt-get update \
  && apt-get install -y --no-install-recommends curl wget \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000
WORKDIR /app
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
# Runs as the unprivileged `node` user (uid 1000) from the base image. Everything above
# stays root-owned and read-only to it; the next/image optimizer cache is the one write.
RUN mkdir -p .next/cache && chown node:node .next/cache
USER node
EXPOSE 3000
CMD ["node", "server.js"]
