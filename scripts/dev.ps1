# Sobe emuladores, backend e frontend em janelas separadas.
# Uso: ./scripts/dev.ps1
$root = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $root 'backend'
$frontend = Join-Path $root 'frontend'
$firebase = Join-Path $root 'firebase'

Start-Process pwsh -ArgumentList '-NoExit', '-Command',
  "Set-Location '$firebase'; firebase emulators:start --only auth,firestore --project demo-smart-groceries --import=../.emulator-data --export-on-exit"

Start-Sleep -Seconds 8

Start-Process pwsh -ArgumentList '-NoExit', '-Command',
  "Set-Location '$backend'; `$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8081'; `$env:FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099'; `$env:APP_AUDIT_SALT='dev-salt-local'; `$env:APP_CORS_ALLOWED_ORIGINS='*'; `$env:SPRING_PROFILES_ACTIVE='dev'; ./mvnw spring-boot:run"

Start-Sleep -Seconds 12

Start-Process pwsh -ArgumentList '-NoExit', '-Command',
  "Set-Location '$frontend'; npm start -- --host 0.0.0.0"

# IP da interface com a rota padrão, usado pelo celular na mesma rede.
$lan = (Get-NetIPAddress -AddressFamily IPv4 -InterfaceIndex (
    Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Sort-Object RouteMetric | Select-Object -First 1
  ).ifIndex).IPAddress

Write-Host 'Emuladores: http://127.0.0.1:4000'
Write-Host 'Frontend:   http://localhost:4200'
Write-Host 'Backend:    http://localhost:8080/api/health'
Write-Host "Celular:    http://${lan}:4200"
