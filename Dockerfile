# syntax=docker/dockerfile:1

# Major version only: minor/patch follow the base images. Used by both the
# build stages (node) and the runtime stage (distroless), so they stay in step.
ARG NODE_MAJOR=26

# Layer order throughout: things that change rarely come first, so editing
# application code never invalidates the dependency or Prisma layers.

# Stage 1: pnpm toolchain for the target platform.
# The pnpm version comes from "packageManager" in package.json via corepack,
# so it is not duplicated here.
FROM node:${NODE_MAJOR}-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH="${PNPM_HOME}:${PATH}"
# Node 26 no longer bundles corepack, so install it explicitly.
RUN npm install --global corepack@latest \
    && npm cache clean --force \
    && corepack enable
WORKDIR /app

# Stage 2: Production dependencies for the target platform.
# `--frozen-lockfile` is pnpm's equivalent of `npm ci`: it never touches the
# lockfile and fails when pnpm-lock.yaml and package.json disagree, so the
# installed tree is exactly what the lockfile records. Integrity hashes in the
# lockfile are verified on every fetch, which also covers the cache mount.
# --ignore-scripts skips postinstall (lefthook is a dev dependency).
FROM base AS prod-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --ignore-scripts --verify-store-integrity

# Stage 3: Generate Prisma Client.
# Runs on the build host's native platform: the generated client is plain
# TypeScript (platform independent), and running the Prisma CLI (WASM) under
# QEMU emulation fails intermittently.
# Only the schema inputs are copied, so application code changes do not re-run it.
FROM --platform=$BUILDPLATFORM node:${NODE_MAJOR}-slim AS generate
ENV PNPM_HOME=/pnpm
ENV PATH="${PNPM_HOME}:${PATH}"
RUN npm install --global corepack@latest \
    && npm cache clean --force \
    && corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-build,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts
COPY prisma.config.ts ./
COPY prisma ./prisma
RUN pnpm run build:prisma

# Stage 4: Distroless runtime (no shell, no package manager, non-root).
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
