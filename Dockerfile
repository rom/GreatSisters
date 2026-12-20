# syntax=docker/dockerfile:1
#
# GreatSisters: one static Go binary with the front-end embedded, running as
# an unprivileged user on a read-only root file system.
#
#   docker build -t greatsisters .
#   docker run -d -p 8080:8080 --read-only --cap-drop ALL \
#     --security-opt no-new-privileges -v greatsisters-data:/data greatsisters
#
# or: docker compose up -d --build   (see docker-compose.yml, docs/INSTALL.md)

ARG GO_IMAGE=golang:1.24-alpine

# --- 1. server (embeds web/public) -------------------------------------------
FROM ${GO_IMAGE} AS server
ARG VERSION=docker
WORKDIR /src
# CGO_ENABLED=0: a static binary, and required by the hardening code.
ENV CGO_ENABLED=0 GOFLAGS=-mod=readonly
COPY go.mod go.sum ./
RUN go mod download
COPY cmd/ cmd/
COPY internal/ internal/
COPY web/embed.go web/
COPY web/public/ web/public/
RUN go build -trimpath -ldflags="-s -w -X main.version=${VERSION}" -o /out/greatsisters ./cmd/greatsisters \
 && mkdir -p /out/data

# --- 2. runtime ----------------------------------------------------------------
# distroless/static: no shell, no package manager; runs as uid/gid 65532.
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=server /out/greatsisters /usr/local/bin/greatsisters
# /data must belong to the runtime user so that a fresh named volume
# inherits the ownership and scores can be written.
COPY --from=server --chown=65532:65532 /out/data /data
ENV GREATSISTERS_ADDR=0.0.0.0 \
    GREATSISTERS_PORT=8080 \
    GREATSISTERS_DATA_DIR=/data
VOLUME /data
EXPOSE 8080
USER 65532:65532
# The image has no curl/wget: the binary probes its own /api/health.
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD ["/usr/local/bin/greatsisters", "-healthcheck"]
ENTRYPOINT ["/usr/local/bin/greatsisters"]
