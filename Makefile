# GreatSisters – build & run helpers.
#
#   make              build the server binary with the game embedded (bin/greatsisters)
#   make run          build and start the server (ADDR / PORT / CONFIG / DATA configurable)
#   make dev          serve web/public straight from disk: edit, reload the browser
#   make test         go vet + Go tests + JavaScript syntax check
#   make release      cross-compiled binaries in dist/ (VERSION=v1.2.3)
#   make help         list all targets
#
# Examples:
#   make run PORT=9000
#   make run ADDR=0.0.0.0 PORT=8080              # reachable from your LAN
#   make run CONFIG=configs/greatsisters.example.yaml
#
# The front-end is plain ES modules in web/public: no build step and no npm.
# The Go package web/ embeds that directory into the binary.

ADDR    ?= 127.0.0.1
PORT    ?= 8080
DATA    ?= data
CONFIG  ?=
BIN     ?= bin/greatsisters
IMAGE   ?= greatsisters
VERSION ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
CERTS   ?= tls

WEB_SRC := $(shell find web/public -type f 2>/dev/null)
GO_SRC  := $(shell find cmd internal web -name '*.go' 2>/dev/null) go.mod go.sum

GO       ?= go
GOFLAGS_BUILD := -trimpath
LDFLAGS  := -s -w -X main.version=$(VERSION)
# Static binaries without cgo: required by the hardening (AllThreadsSyscall).
export CGO_ENABLED = 0

RUN_ARGS := -addr $(ADDR) -port $(PORT) -data-dir $(DATA) $(if $(CONFIG),-config $(CONFIG))

.DEFAULT_GOAL := build
.PHONY: all build run dev test test-go test-web lint fmt screenshots \
        release docker-build docker-run certs clean help

all: build

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}'

build: $(BIN) ## Build the server binary with the game embedded (bin/greatsisters)

$(BIN): $(GO_SRC) $(WEB_SRC)
	@mkdir -p $(dir $(BIN))
	$(GO) build $(GOFLAGS_BUILD) -ldflags "$(LDFLAGS)" -o $(BIN) ./cmd/greatsisters

run: build ## Build and run the server (ADDR, PORT, DATA, CONFIG)
	./$(BIN) $(RUN_ARGS)

dev: ## Serve web/public from disk (front-end edits need only a browser reload), hardening off
	$(GO) run ./cmd/greatsisters $(RUN_ARGS) -static web/public -harden=false -log-level debug

test: test-go test-web ## Run all tests

test-go: ## go vet + Go unit tests (including the hardening tests)
	$(GO) vet ./...
	$(GO) test ./...

test-web: ## Syntax-check every JavaScript file as an ES module (needs node)
	@set -e; for f in $$(find web/public -name '*.js'); do \
	  node --input-type=module --check < $$f || { echo "in $$f"; exit 1; }; \
	done; echo "JavaScript syntax OK"
	@node web/i18n_test.mjs

lint: ## go vet, gofmt check and shellcheck (if installed)
	$(GO) vet ./...
	@out=$$(gofmt -l cmd internal web/*.go); if [ -n "$$out" ]; then echo "gofmt needed:"; echo "$$out"; exit 1; fi
	@if command -v shellcheck >/dev/null; then \
	  shellcheck scripts/*.sh deploy/selinux/build.sh && echo "shellcheck OK"; \
	else echo "shellcheck not installed, skipped"; fi

fmt: ## Format the Go code
	gofmt -w cmd internal web/*.go

screenshots: ## Regenerate docs/images (needs node + playwright + chromium; starts its own server)
	node scripts/screenshots.mjs

release: ## Cross-compile release binaries into dist/ (VERSION=v1.2.3)
	@rm -rf dist && mkdir -p dist
	@set -e; for target in linux/amd64 linux/arm64 darwin/amd64 darwin/arm64 windows/amd64; do \
	  os=$${target%/*}; arch=$${target#*/}; ext=; [ $$os = windows ] && ext=.exe; \
	  out=dist/greatsisters-$(VERSION)-$$os-$$arch$$ext; \
	  echo "  $$out"; \
	  GOOS=$$os GOARCH=$$arch $(GO) build $(GOFLAGS_BUILD) -ldflags "$(LDFLAGS)" -o $$out ./cmd/greatsisters; \
	done
	@cd dist && (sha256sum * 2>/dev/null || shasum -a 256 *) > SHA256SUMS && echo "  dist/SHA256SUMS"

docker-build: ## Build the Docker image (IMAGE, VERSION)
	docker build --build-arg VERSION=$(VERSION) -t $(IMAGE):$(VERSION) -t $(IMAGE):latest .

docker-run: docker-build ## Run the image hardened on PORT, scores in the greatsisters-data volume
	docker run --rm -it -p $(PORT):8080 --read-only --cap-drop ALL --security-opt no-new-privileges \
	  --tmpfs /tmp:size=8m -v greatsisters-data:/data --name greatsisters $(IMAGE):latest

certs: ## Create a local CA + self-signed certificate in tls/ (NAMES="game.lan 192.168.1.20")
	scripts/gen-selfsigned.sh -o $(CERTS) $(NAMES)

clean: ## Remove build output (bin/, dist/)
	rm -rf bin dist
