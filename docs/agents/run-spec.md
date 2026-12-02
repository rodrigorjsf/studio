# run-spec settings

typecheck: node scripts/test-env.mjs run -- node node_modules/typescript/bin/tsc --noEmit && node scripts/check-split-layouts.mjs
lint: none
test: node scripts/test-env.mjs run -- node --test --test-concurrency=1 "tests/**/*.test.mjs"
max-parallel: 2
