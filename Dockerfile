# syntax=docker/dockerfile:1

ARG NODE_MAJOR=26

FROM node:${NODE_MAJOR}-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH="${PNPM_HOME}:${PATH}"
WORKDIR /app
# The pnpm version is read from .tool-versions (the single source of truth shared
# with mise) instead of a `packageManager` field, because Node 26 no longer
# bundles Corepack. Node.js is not read from it: the build stages only need the
# major version, and the runtime image pins only the major as well.
COPY .tool-versions ./
RUN npm install --global "pnpm@$(awk '$1 == "pnpm" { print $2 }' .tool-versions)" \
    && npm cache clean --force

# --ignore-scripts skips postinstall (lefthook is a dev dependency).
FROM base AS prod-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --ignore-scripts --verify-store-integrity

# Runs on the build host's native platform: the generated client is plain
# TypeScript (platform independent), and running the Prisma CLI (WASM) under
# QEMU emulation fails intermittently.
FROM --platform=$BUILDPLATFORM node:${NODE_MAJOR}-slim AS generate
ENV PNPM_HOME=/pnpm
ENV PATH="${PNPM_HOME}:${PATH}"
WORKDIR /app
COPY .tool-versions ./
RUN npm install --global "pnpm@$(awk '$1 == "pnpm" { print $2 }' .tool-versions)" \
    && npm cache clean --force
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-build,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts
COPY prisma.config.ts ./
COPY prisma ./prisma
RUN pnpm run build:prisma

# Files stay root-owned and not writable by the runtime user (nonroot), so a
# compromised process cannot modify the application code.
# The entrypoint is already `node`, so CMD holds only its arguments.
FROM gcr.io/distroless/nodejs${NODE_MAJOR}-debian13:nonroot
WORKDIR /app
ENV NODE_ENV=production

COPY --from=prod-deps --chmod=u=rwX,go=rX /app/node_modules ./node_modules
COPY --chmod=u=rwX,go=rX package.json ./
COPY --chmod=u=rwX,go=rX prisma ./prisma
COPY --from=generate --chmod=u=rwX,go=rX /app/pkg/adaptors/prisma ./pkg/adaptors/prisma
COPY --chmod=u=rwX,go=rX pkg ./pkg
COPY --chmod=u=rwX,go=rX main.ts ./

EXPOSE 3000
CMD ["--enable-source-maps", "main.ts"]
