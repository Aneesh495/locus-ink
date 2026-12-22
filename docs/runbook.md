# Operator runbook

| Operation | Command |
| --- | --- |
| Verify the pinned runtime | `npm run bootstrap` |
| Start the loopback studio | `npm start -- --port 4173` |
| Run unit and integration tests | `npm test` |
| Run a standalone Chrome workflow | `node tools/browser.js .evidence/browser` |
| Verify live Desmos | `node tools/desmos-live.js .evidence/desmos-live` then `node tools/verify-desmos.js .evidence/desmos-live` |
| Run text compositions | `node tools/composition-eval.js .evidence/compositions` then `node tools/verify-composition.js .evidence/compositions` |
| Run artist holdout | `node tools/artist-eval.js .evidence/artist-holdout` then `node tools/verify-artist.js .evidence/artist-holdout` |
| Train checkpoints locally | `npm run train -- .evidence/training` |
| Generate a new evidence directory | `npm run acceptance -- .evidence/acceptance` |
| Replay that directory | `npm run verify -- .evidence/acceptance` |
| Package an exact local source commit | `npm run release -- v0.1.0-preview.5 <40-character-sha> <new-directory>` |

Override Chrome with the `LOCUS_CHROME` executable path. The browser harness uses an isolated profile and a loopback server. Use the recorded Node version, platform and CPU architecture to reproduce the full synthetic campaign byte for byte. The artist verifier permits only bounded scene coefficient roundoff on a different platform and checks the equations and PNG bytes exactly. The software also runs natively on macOS with the pinned runtime.

The release workflow stages packages from a Git archive of the dispatched revision, runs a clean demo and invalid-input exercise, runs Chrome and the acceptance replay, and publishes a prerelease after checksum staging. Public downloads include `SHA256SUMS` and the exact Git revision. Check the hashes with `sha256sum -c SHA256SUMS` or `shasum -a 256 -c SHA256SUMS`. A checksum verifies bytes.

## Recovery

- **Invalid equation or coefficient.** Use the typed error path to identify the layer or parameter. The editor retains the last accepted scene. The CLI writes no bundle for a failed program.
- **Job canceled or timed out.** The browser terminates the fit worker. Retry after changing the prompt or reference.
- **Port in use.** Start with a different loopback port. Port 0 selects a free port and prints the actual URL.
- **Existing output.** Choose a fresh directory. A successful bundle is published by renaming its complete staging directory. Duplicate requests do not overwrite a previous result.
- **Process killed during write.** An interrupted process may leave a sibling `.writing` lock and hidden uniquely named staging folder. Confirm that no writer is running and preserve any needed staging contents before removing the stale lock. Retry to a new directory if ownership is unclear.
- **Storage unavailable.** Browser changes remain in memory for that session. Export scene JSON before closing. For failed CLI writes, free local space or select a destination with capacity.

Training is CPU-only on generated fixtures. The artist evaluation uses licensed external references. The operator uses small local evidence directories and isolated temp profiles. Follow the project-wide 5 GB attributable storage cap and 400 GB total machine-used cap when retaining additional runs.
