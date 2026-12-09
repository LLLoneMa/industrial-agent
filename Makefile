PYTHON ?= python3.11
OUTPUT ?= output
PLATFORM ?= all

.PHONY: build check test

build:
	$(PYTHON) -B scripts/build.py --output "$(OUTPUT)" --platform "$(PLATFORM)" --archives

check:
	$(PYTHON) -B scripts/validate.py

test:
	$(PYTHON) -B -m unittest discover -s scripts -p 'test_*.py'
