# Frontend image: build the static files, serve them with nginx.
#
# pnpm comes from the "packageManager" field in package.json through corepack, so the
# image uses exactly that version. pnpm@latest broke the build once pnpm 12 shipped:
# it blocks the build scripts of esbuild and vue-demi by default and fails with
# ERR_PNPM_IGNORED_BUILDS. pnpm-lock.yaml is lockfileVersion 9.0, written by pnpm 9.
# To upgrade pnpm, change packageManager and regenerate the lockfile in the same commit.
FROM node:20.20.2-alpine AS base_env

ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable

WORKDIR /app

COPY package.json pnpm-lock.yaml ./
# The pnpm store is a BuildKit cache mount: when pnpm-lock.yaml changes, only the packages that
# changed are downloaded. node_modules itself is still written into the image layer.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    corepack install && pnpm install --frozen-lockfile --store-dir /pnpm/store

FROM base_env AS builder

COPY . .
RUN pnpm run build

FROM nginx:1.31.10-alpine AS prod

COPY --from=builder /app/dist /usr/share/nginx/html

COPY nginx.conf /etc/nginx/conf.d/default.conf

CMD ["nginx", "-g", "daemon off;"]
