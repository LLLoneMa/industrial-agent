PYTHON ?= python3.11
OUTPUT ?= output
PLATFORM ?= all

.PHONY: build check

build:
	$(PYTHON) -B scripts/build.py --output "$(OUTPUT)" --platform "$(PLATFORM)" --archives

check:
	$(PYTHON) -B scripts/validate.py
