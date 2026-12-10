$ErrorActionPreference = 'Stop'
$orchestratorRoot = Split-Path -Parent $PSScriptRoot
$distribution = Join-Path $orchestratorRoot 'dist'
$releaseManifest = Get-Content -Raw (Join-Path $orchestratorRoot 'orchestrator/manifest.json') | ConvertFrom-Json
$releaseZip = Join-Path $distribution "chatgpt-web-orchestrator-$($releaseManifest.version).zip"
$releaseHash = (Get-FileHash -LiteralPath $releaseZip -Algorithm SHA256).Hash.ToLowerInvariant()
$qaName = 'orchestrator-qa-' + [Guid]::NewGuid().ToString('N').Substring(0, 12)
$qaProfile = Join-Path $env:LOCALAPPDATA $qaName
$qaExtension = Join-Path $distribution ($qaName + '-installed')
Expand-Archive -LiteralPath $releaseZip -DestinationPath $qaExtension

function Invoke-QABrowser {
    $result = & agent-browser --session $qaName @args
    if ($LASTEXITCODE -ne 0) { throw "Chromium-Prüfung fehlgeschlagen: $($args[0])" }
    return ($result -join "`n")
}

function Read-QAResult([string]$source) {
    $encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($source))
    return (Invoke-QABrowser eval -b $encoded | ConvertFrom-Json)
}

function Get-QAFixture([string]$file, [string[]]$checks) {
    if ($checks.Count -eq 0) { throw "Keine Prüfergebnisse aus $file" }
    return [ordered]@{
        file = $file
        sha256 = (Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $orchestratorRoot $file)).Hash.ToLowerInvariant()
        checks = $checks
    }
}

function Stop-IsolatedQABrowser {
    $profileSwitch = '(?:^|\s)(?:"--user-data-dir=' + [regex]::Escape($qaProfile) + '"|--user-data-dir="?' + [regex]::Escape($qaProfile) + '"?)(?=\s|$)'
    $process = @(Get-CimInstance Win32_Process -Filter "Name = 'chrome.exe'" | Where-Object {
        $_.CommandLine -match $profileSwitch -and $_.CommandLine -notmatch '(?:^|\s)--type='
    })
    if ($process.Count -ne 1) { throw 'The exact isolated Chromium profile could not be identified for the crash test.' }
    $browserProcessId = $process[0].ProcessId
    Stop-Process -Id $browserProcessId -Force -ErrorAction Stop
    if (Get-Process -Id $browserProcessId -ErrorAction SilentlyContinue) { throw 'Isolated Chromium did not exit.' }
    & agent-browser --session $qaName close | Out-Null
    return $true
}

try {
    $null = Invoke-QABrowser --profile $qaProfile --proxy 'http://127.0.0.1:9' --extension $qaExtension open 'chrome://extensions'
    $extensions = @(Read-QAResult '[...document.querySelector("extensions-manager").shadowRoot.querySelector("extensions-item-list").shadowRoot.querySelectorAll("extensions-item")].map(e=>({id:e.id,name:e.data?.name,version:e.data?.version}))')
    $extension = @($extensions | Where-Object { $_.name -eq $releaseManifest.name -and $_.version -eq $releaseManifest.version })
    if ($extension.Count -ne 1) { throw "Das extrahierte ZIP ist nicht eindeutig als $($releaseManifest.version) installiert." }
    $extensionPage = "chrome-extension://$($extension[0].id)/index.html"
    $null = Invoke-QABrowser open $extensionPage
    $loaded = Read-QAResult '({version:chrome.runtime.getManifest().version,control:!!document.querySelector("#pipeline-control"),store:!!globalThis.YOLOOrchestratorStore,pipeline:!!globalThis.YOLOPipeline,preferences:!!globalThis.YOLOOrchestratorPreferences,graph:!!globalThis.VisualWorkflow})'
    if ($loaded.version -ne $releaseManifest.version -or !$loaded.control -or !$loaded.store -or !$loaded.pipeline -or !$loaded.preferences -or !$loaded.graph) {
        throw 'Die erwarteten Produktionsmodule sind nicht geladen.'
    }
    $fixtures = @()
    foreach ($fixture in @('tests/browser-orchestrator.fixture.cjs', 'tests/browser-pipeline-ui.fixture.cjs', 'tests/browser-operator-review.fixture.cjs', 'tests/browser-visual-workflow.fixture.cjs')) {
        $result = Read-QAResult ([IO.File]::ReadAllText((Join-Path $orchestratorRoot $fixture)))
        $checks = $result.checks
        if (!$checks) { $checks = $result.passed }
        $fixtures += Get-QAFixture $fixture $checks
        if ($result.pipelineId) { $restartPipeline = $result.pipelineId }
        if ($result.recovery) { $restartRecovery = $result.recovery }
    }
    $abruptExit = Stop-IsolatedQABrowser
    $null = Invoke-QABrowser --profile $qaProfile --proxy 'http://127.0.0.1:9' --extension $qaExtension open $extensionPage
    $restartSource = '(async()=>{const {state}=await YOLOOrchestratorStore.run({type:"read"});const p=state.pipelines.find(x=>x.plan.id==="ID_PLACEHOLDER");return {revision:p?.revision,done:p&&Object.values(p.runs).filter(x=>x.status==="SUCCESS").length,reserved:p&&Object.values(p.runs).filter(x=>x.status==="RESERVED").length,copied:!document.querySelector("#pipeline-copy-panel").hidden};})()'
    if ($restartPipeline -notmatch '^ui-\d+$') { throw 'Keine Referenz auf den Chromium-Pipelinezustand.' }
    $restart = Read-QAResult ($restartSource.Replace('ID_PLACEHOLDER', $restartPipeline))
    if ($restart.revision -ne 2 -or $restart.done -ne 1 -or $restart.reserved -lt 1 -or $restart.copied) {
        throw 'Persistenzprüfung nach Chromium-Neustart fehlgeschlagen.'
    }
    $recoveryFixture = 'tests/browser-recovery-after-restart.fixture.cjs'
    $recoverySource = [IO.File]::ReadAllText((Join-Path $orchestratorRoot $recoveryFixture))
    $restartRecovery | Add-Member -NotePropertyName abrupt -NotePropertyValue $abruptExit -Force
    $recoveryAfterRestart = Read-QAResult ($recoverySource.Replace('RECOVERY_INPUT', ($restartRecovery | ConvertTo-Json -Compress)))
    $fixtures += Get-QAFixture $recoveryFixture $recoveryAfterRestart.checks
    $picker = 'tests/browser-picker.fixture.html'
    $chromium = Get-ChildItem -LiteralPath (Join-Path $env:LOCALAPPDATA 'ms-playwright') -Directory -Filter 'chromium-*' |
        Sort-Object Name -Descending | Select-Object -First 1
    if (!$chromium) { throw 'Playwright Chromium fehlt fuer die lokale Picker-Fixture.' }
    $pickerBrowser = Join-Path $chromium.FullName 'chrome-win64/chrome.exe'
    $pickerProfile = $qaProfile + '-picker'
    $pickerRunner = 'const {execFileSync}=require("node:child_process");const {pathToFileURL}=require("node:url");const [chrome,profile,fixture]=process.argv.slice(2);const output=execFileSync(chrome,["--headless=new","--disable-gpu","--disable-background-networking","--no-first-run","--user-data-dir="+profile,"--virtual-time-budget=12000","--dump-dom",pathToFileURL(fixture).href],{encoding:"utf8",timeout:25000});const passed=output.match(/data-state="passed">([^<]+)<\/pre>/);if(!passed)throw new Error("Picker-Fixture failed");console.log(passed[1]);'
    $pickerChecks = $pickerRunner | & node - $pickerBrowser $pickerProfile (Join-Path $orchestratorRoot $picker)
    if ($LASTEXITCODE -ne 0) { throw 'Picker-Fixture fehlgeschlagen.' }
    $fixtures += Get-QAFixture $picker ($pickerChecks | ConvertFrom-Json)
    $migration = $null
    $previousZip = Join-Path $distribution 'chatgpt-web-orchestrator-0.2.0.zip'
    if (Test-Path -LiteralPath $previousZip) {
        $null = Invoke-QABrowser close
        $migrationProfile = $qaProfile + '-migration'
        $migrationExtension = $qaExtension + '-migration'
        Expand-Archive -LiteralPath $previousZip -DestinationPath $migrationExtension
        $null = Invoke-QABrowser --profile $migrationProfile --proxy 'http://127.0.0.1:9' --extension $migrationExtension open 'chrome://extensions'
        $legacy = @(Read-QAResult '[...document.querySelector("extensions-manager").shadowRoot.querySelector("extensions-item-list").shadowRoot.querySelectorAll("extensions-item")].map(e=>({id:e.id,version:e.data?.version}))' | Where-Object version -eq '0.2.0')
        if ($legacy.Count -ne 1) { throw 'Das fruehere ZIP ist nicht eindeutig als 0.2.0 geladen.' }
        $legacyPage = "chrome-extension://$($legacy[0].id)/index.html"
        $null = Invoke-QABrowser open $legacyPage
        $oldConfig = Get-Content -Raw (Join-Path $orchestratorRoot 'docs/orchestrator/project-config.example.json')
        $seed = @'
(async () => {
  const { run } = YOLOOrchestratorStore;
  const config = OLD_CONFIG;
  await run({ type: "addProject", config });
  const route = { pipelineId: "migration", confirmed: true };
  const agents = ["open", "done"].map(id => ({ id, url: "https://chatgpt.com/c/migration-" + id, budget: 4 }));
  const steps = agents.map(({ id }) => ({ id, agent: id, prompt: "Migration" }));
  await run({ ...route, type: "pipeline/add", plan: { id: "migration", agents, steps, concurrency: 2 } });
  await run({ ...route, type: "pipeline/control", status: "READY" });
  for (const step of steps) {
    const { ticket } = await run({ ...route, type: "pipeline/reserve", revision: 1, step: step.id });
    await run({ ...route, type: "pipeline/begin", ticket, observation: {
      bindingKey: ticket, status: "READY", observedAt: Date.now(), model: "fixture-model", effort: "medium"
    } });
    const outcome = step.id === "open" ? "UNKNOWN" : "SENT";
    await run({ ...route, type: "pipeline/delivery", ticket, outcome, proof: "0.2.0 fixture receipt" });
    if (outcome === "SENT") await run({ ...route, type: "pipeline/result", ticket, outcome: "SUCCESS", proof: "0.2.0 fixture result" });
  }
  const { state } = await run({ type: "read" });
  return { version: chrome.runtime.getManifest().version, state };
})()
'@
        $before = Read-QAResult ($seed.Replace('OLD_CONFIG', $oldConfig))
        $null = Invoke-QABrowser close
        Expand-Archive -LiteralPath $releaseZip -DestinationPath $migrationExtension -Force
        $null = Invoke-QABrowser --profile $migrationProfile --proxy 'http://127.0.0.1:9' --extension $migrationExtension open $legacyPage
        $after = Read-QAResult '(async()=>({version:chrome.runtime.getManifest().version,state:(await YOLOOrchestratorStore.run({type:"read"})).state}))()'
        if ($before.version -ne '0.2.0' -or $after.version -ne $releaseManifest.version -or
            ($before.state | ConvertTo-Json -Depth 30 -Compress) -cne ($after.state | ConvertTo-Json -Depth 30 -Compress)) {
            throw 'Die Migration hat vorhandene Rollen oder Ablaufzustaende veraendert.'
        }
        $migration = [ordered]@{
            from = $before.version
            fromSha256 = (Get-FileHash -LiteralPath $previousZip -Algorithm SHA256).Hash.ToLowerInvariant()
            to = $after.version
            retained = $true
        }
    }
    $report = [ordered]@{
        version = $loaded.version
        sha256 = $releaseHash
        installed = $true
        restarted = $true
        abruptExit = $abruptExit
        extensionId = $extension[0].id
        fixtures = $fixtures
        migration = $migration
    }
    $report | ConvertTo-Json -Depth 7 | Set-Content -Encoding UTF8 (Join-Path $distribution 'orchestrator-browser-proof.json')
    $fixtures | ForEach-Object { "$($_.file): $($_.checks.Count) bestanden" }
    "Archiv $releaseHash installiert, Produktionsmodule und Neustart bestätigt."
} finally {
    & agent-browser --session $qaName close | Out-Null
}
