$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
$priorNodePath = $env:NODE_PATH
try {
  $dependencies = '.test-build/pg'
  if (!(Test-Path "$dependencies/node_modules/@electric-sql/pglite") -or !(Test-Path "$dependencies/node_modules/fake-indexeddb")) {
    npm.cmd install --prefix $dependencies --no-save --ignore-scripts --no-audit --no-fund '@electric-sql/pglite@0.6.4' 'fake-indexeddb@6.2.9'
    if ($LASTEXITCODE) { throw 'Could not install test-only dependencies' }
  }
  $env:NODE_PATH = (Resolve-Path "$dependencies/node_modules").Path
  node_modules\.bin\tsc.cmd --target es2022 --module commonjs --skipLibCheck --strict --outDir .test-build/diary src/app/features/diary/diary-store.ts src/app/features/diary/panchang.ts src/app/features/quotations/estimate.ts src/app/features/assistant/intent.ts
  if ($LASTEXITCODE) { throw 'Workspace compilation failed' }
  node --test tests/domain/diary-db.cjs tests/domain/diary-store.cjs tests/domain/calendar.cjs tests/domain/assistant.cjs tests/domain/panchang.cjs
  if ($LASTEXITCODE) { throw 'Workspace tests failed' }
} finally {
  $env:NODE_PATH = $priorNodePath
  Pop-Location
}
