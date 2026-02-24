.PHONY: plumber.dev dev build

plumber.dev:
	bun run dev

dev: plumber.dev

build:
	bun run build
