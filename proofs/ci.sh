#!/usr/bin/env bash
# Runs inside the rocq/rocq-prover:9.2 image (.github/workflows/proof.yml); /src is the repo, read-only.
# Builds Mi-Cho-Coq at a pinned commit, then checks the files in proofs/ against contracts/sprinkler_tz.tz.
set -euo pipefail

# Mi-Cho-Coq has no release that covers DUP n, UNPAIR or CONTRACT %entrypoint (1.0.0, 2021, needs
# Coq < 8.12), so this uses its dev branch, pinned. 89f955e1 = 15 Dec 2026; its own CI passed.
MCC_COMMIT=89f955e152ba56e3a00c01a1086739cb505268ad

if [ -n "${COMPILER_EDGE:-}" ]; then opam switch "$COMPILER_EDGE"; fi
eval "$(opam env)"

# Rocq 9 calls the compiler `rocq compile`; `coqc` exists only if the compatibility package is installed
# (run 2, 20 Dec 2026: "coqc: command not found" in rocq/rocq-prover:9.2). Use whichever is there.
if command -v coqc >/dev/null 2>&1; then COMPILE=(coqc)
elif command -v rocq >/dev/null 2>&1; then COMPILE=(rocq compile)
else
  echo "ci.sh: neither coqc nor rocq is on PATH" >&2
  echo "PATH=$PATH" >&2; opam switch list >&2 || true; ls "$(opam var bin 2>/dev/null || echo /nonexistent)" >&2 || true
  exit 127
fi
"${COMPILE[0]}" --version
echo "compiler: ${COMPILE[*]}"

work=$(mktemp -d)
git clone --quiet https://gitlab.com/nomadic-labs/mi-cho-coq.git "$work/mi-cho-coq"
git -C "$work/mi-cho-coq" checkout --quiet "$MCC_COMMIT"
git -C "$work/mi-cho-coq" log -1 --format='Mi-Cho-Coq %H (%cs): %s'

sudo apt-get update -y -q
# coq-moment (a Mi-Cho-Coq dependency) needs Ruby from the system. opam stops to ask before installing
# system packages, and in CI nobody answers (run 3, 20 Dec 2026: "[1/2/3/4] 4", exit 10). So install it
# here, and let opam install any other system package it asks for without stopping.
sudo apt-get install -y -q ruby
export OPAMCONFIRMLEVEL=unsafe-yes
opam update -y
opam pin add -y --no-action -k path coq-mi-cho-coq "$work/mi-cho-coq"
opam install -y coq-mi-cho-coq

cp -r /src/proofs "$work/proofs"
cd "$work/proofs"
bash gen.sh /src/contracts/sprinkler_tz.tz SprinklerSource.v
"${COMPILE[@]}" -Q . Sprinkler SprinklerSource.v
"${COMPILE[@]}" -Q . Sprinkler Typecheck.v
echo "OK: Mi-Cho-Coq parses and type-checks contracts/sprinkler_tz.tz"
# A proof script that loops would otherwise run until the job's 90-minute limit.
timeout 900 "${COMPILE[@]}" -Q . Sprinkler Conservation.v
echo "OK: Conservation.v (step 2): one transfer per entry, amounts sum to AMOUNT"
timeout 900 "${COMPILE[@]}" -Q . Sprinkler Refusals.v
echo "OK: Refusals.v (step 3): empty list, more than 100 entries, or a zero amount is refused"
