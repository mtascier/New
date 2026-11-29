#!/usr/bin/env bash
# Recon: clone target repos, summarize size / history / audit tags / compiler config, flag solc bug ranges.
# Usage: recon.sh <workdir> <org/repo> [<org/repo> ...]
# Also installs Foundry into <workdir>/foundry if forge is missing (see knowledge/environment.md).
set -uo pipefail
W=${1:?workdir}; shift
mkdir -p "$W"; cd "$W"

if ! command -v forge >/dev/null && [ ! -x "$W/foundry/forge" ]; then
  echo "[*] installing foundry 1.7.1 into $W/foundry"
  mkdir -p foundry && (cd foundry && curl -sSL -o f.tgz \
    https://github.com/foundry-rs/foundry/releases/download/v1.7.1/foundry_v1.7.1_linux_amd64.tar.gz && tar xzf f.tgz && rm f.tgz)
fi

for R in "$@"; do
  N=$(basename "$R")
  [ -d "$N" ] || git clone -q --recursive "https://github.com/$R.git" "$N" 2>/dev/null || git clone -q "https://github.com/$R.git" "$N"
  (cd "$N" && git fetch -q origin 'refs/tags/*:refs/tags/*' 2>/dev/null; git submodule update -q --init --recursive --depth 1 2>/dev/null)
  echo; echo "================ $R"
  cd "$N"
  echo "-- last commits"; git log -5 --format='   %h %ad %s' --date=short
  echo "-- tags: $(git tag | tr '\n' ' ')"
  SRC=$(ls -d contracts src 2>/dev/null | head -1)
  echo "-- src dir: ${SRC:-?}"
  if [ -n "$SRC" ]; then
    echo "-- nSLOC (non-test .sol, top 15):"
    find "$SRC" -name '*.sol' -not -path '*/test/*' -not -path '*/mocks/*' -not -path '*/interfaces/*' \
      | xargs -r wc -l | sort -n | tail -15 | sed 's/^/   /'
  fi
  for cfg in foundry.toml hardhat.config.ts hardhat.config.js; do
    [ -f "$cfg" ] && echo "-- $cfg:" && grep -E "solc|version|via_ir|viaIR|optimizer|evm_version" "$cfg" | sed 's/^/   /'
  done
  SOLC=$(grep -hoE "solc[_ ]*(version)?\s*=\s*['\"]?0\.8\.[0-9]+" foundry.toml 2>/dev/null | grep -oE "0\.8\.[0-9]+" | head -1)
  VIAIR=$(grep -hE "via_ir\s*=\s*true|viaIR:\s*true" foundry.toml hardhat.config.* 2>/dev/null | head -1)
  if [ -n "$SOLC" ]; then
    MINOR=${SOLC##*.}
    if [ "$MINOR" -ge 28 ] && [ "$MINOR" -le 33 ] && [ -n "$VIAIR" ]; then
      echo "!! solc $SOLC + via_ir: TSTORE-poison range. transient vars with delete:"
      grep -rnE "\btransient\b" --include=*.sol "${SRC:-.}" | grep -v "//" | head || echo "   none (not affected)"
    fi
  fi
  echo "-- docs mentioning known issues / audits:"
  grep -rliE "known issue|acknowledged|audit" --include=*.md . 2>/dev/null | grep -v node_modules | head -8 | sed 's/^/   /'
  cd "$W"
done
echo; echo "[next] python3 tools/stripdiff.py <repo> --all-tags ; python3 tools/pattern_scan.py <repo>/<src>"
