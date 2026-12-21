#!/usr/bin/env bash
# Stress the Mac player's queue, speech payload, panel placement, and text edges.
# Re-run with the same seed: the fuzz cases are deterministic.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
exec swift test --filter 'PlaybackFuzzTests|FetchLedgerTests|ReadAttemptTests|PanelPlacementTests|ClickToJumpTests|SpokenWordTests|TtsErrorTests|PlaybackQueueTests|PanelClockTests'
