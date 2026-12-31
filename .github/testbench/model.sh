#!/usr/bin/env bash
set -euo pipefail
# Keep the inference process isolated from package installation and test execution.
dir=$(mktemp -d "$RUNNER_TEMP/ai.XXXXXXXX")
fetch() {
  curl --proto '=https' --proto-redir '=https' --retry 3 --max-time 240 -fsSL "$1" -o "$dir/$2"
  echo "$3  $dir/$2" | sha256sum -c -
}
fetch https://github.com/ggml-org/llama.cpp/releases/download/b8200/llama-b8200-bin-ubuntu-x64.tar.gz llama.tar.gz fcf928f21aa06f209586a32478354549f7670e917cc882520d5f7806b8ec5be3
tar xzf "$dir/llama.tar.gz" -C "$dir"
fetch https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF/resolve/f86cb2c1fa58255f8052cc32aeede1b7482d4361/qwen2.5-coder-1.5b-instruct-q4_k_m.gguf model.gguf cc324af070c2ecbfd324a30884d2f951a7ff756aba85cb811a6ec436933bb046
server=$(find "$dir" -type f -name llama-server -print -quit)
LD_LIBRARY_PATH="$(dirname "$server")" "$server" -m "$dir/model.gguf" -c 4096 -np 1 --threads 4 \
  --host 127.0.0.1 --port 18297 --no-webui >"$dir/server.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" || true' EXIT
for attempt in {1..60}; do
  if ! kill -0 "$pid"; then tail -30 "$dir/server.log"; exit 1; fi
  if curl -fs http://127.0.0.1:18297/health >/dev/null; then
    node .github/testbench/ai.mjs
    exit 0
  fi
  sleep 1
done
echo 'Testbench model startup timed out' >&2
exit 1
