.PHONY: plumber.dev dev

plumber.dev:
	python3 -m http.server 2300

dev: plumber.dev
