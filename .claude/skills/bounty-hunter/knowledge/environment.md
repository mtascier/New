# Environment notes (Claude Code cloud container)

- Foundry: not preinstalled. `recon.sh` installs 1.7.1 from GitHub releases into <workdir>/foundry.
  Use the target's pinned version if different (foundry.toml `solc`, README).
- Submodules: `git clone --depth` skips them; run `git submodule update --init --recursive --depth 1`.
- Memory: ~16 GB shared by all processes. Use `forge test -j 1` for heavy fuzz; never run Halmos in parallel
  with forge. Halmos on 512-bit mulDiv math → solver OOM (returncode -9).
- Halmos: `pip install halmos`; needs forge on PATH; `--function` takes a plain name (no ^…$ anchors).
- Read-only RPC that worked: https://ethereum-rpc.publicnode.com (eth_getCode). Never send transactions.
- pdftotext available (/usr/bin/pdftotext) for audit PDFs.
- Background long runs: use run_in_background; foreground limit 10 min.
- Scratch work in the session scratchpad; persist reusable artifacts into this skill dir and commit.
