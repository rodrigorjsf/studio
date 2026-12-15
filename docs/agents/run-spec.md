# run-spec settings

typecheck: node scripts/test-env.mjs run -- node node_modules/typescript/bin/tsc --noEmit && node scripts/check-split-layouts.mjs
lint: none
test: node scripts/test-each.mjs
max-parallel: 1

`test-each` runs the suite's files in parallel on this computer's cores and memory, so a second ticket's run would compete with the first for them: `max-parallel` stays 1.
