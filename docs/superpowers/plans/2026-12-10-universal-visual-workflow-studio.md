# Universal Visual Workflow Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Gewählte Ausführung:** Subagent-driven (vom Nutzer bestätigt). Isolierter Implementierungsbranch, ein frischer Implementierungs- und Review-Kontext je Task, Review von Spezifikation und Codequalität, Fortschrittsledger und abschließender Gesamtbranch-Review.

**Goal:** Den vollständigen Soll-Zustand der freigegebenen Projektvision als schlanke, universelle, installierbare ChatGPT-Web-Browser-Erweiterung verwirklichen.

**Architecture:** Den vorhandenen Graph-Kern, die Browser-Anbindung und den React-Flow-Editor gezielt konsolidieren und ergänzen. Ein gemeinsames Konfigurationsmodell, eine Ausführungslogik, ein ChatGPT-Web-Adapter und eine Oberfläche; fachliche Arbeit und Entscheidungen erfolgen ausschließlich in Chats. Keine parallele Neuentwicklung neben funktionierenden Mechanismen.

**Tech Stack:** Vorhandenes JavaScript/JSX, Chromium Manifest V3, Node.js >=20, Chromium >=120, React 19.3.1, @xyflow/react 13.0.3, @dagrejs/dagre 3.1.4, esbuild 0.28.2, Node Test Runner (`node:test`, `node:assert/strict`). Versionsangaben sind der untersuchte Bestand, keine neuen festen Bibliotheksvorgaben.

**Spec:** [`../../../PROJECT_VISION.md`](../../../PROJECT_VISION.md) (freigegebener Master-Prompt mit allen 20 Abschnitten); [`../../../references/chatgpt-exporter/README.md`](../../../references/chatgpt-exporter/README.md) und unveränderte Exporter-Datei.

**Arbeitssteuerung:** [AGENTS.md](../../../AGENTS.md) verbindet Skills, Ausführung, aktuelle [GitHub-Issues](https://github.com/ErpeUser/chatgpt-web-orchestrator/issues) (#6–#18) und Nachweise. Vor dem Start und bei Wiederaufnahme lesen; vorhandene Tasks/Issues gezielt aktualisieren, nicht erneut anlegen.

**Repository:** https://github.com/ErpeUser/chatgpt-web-orchestrator, `main`, untersuchter Commit `06d88769d4be21993c88ead17cf62d09d1d017c2`, Git-Tree `c6b67c397b3b983c0738130b862af8bff21d82e6`, Studio 0.3.1. Stand 10.12.2026. Dieser Plan ist ein Ausführungsvorschlag, kein Nachweis bereits umgesetzter Änderungen. Die Ausführungsbaseline vom 10.12.2026 ist `4c41bb5c9be946129a21e1885cb79fd5003109ee`, Tree `bbc1fd7fe38e44d375b3cc5184032d54e37b8004`; [Quellenprüfung](../../orchestrator/source-audit.md) dokumentiert den unveränderten Produktcode, aktuelle Befehle und Exitcodes. [Abdeckungsmatrix](../../orchestrator/universal-acceptance.md) ordnet alle 20 Visionsabschnitte und die alten 172 Kriterien zu.

## Global Constraints

- **Maximale funktionale Flexibilität bei minimaler technischer und visueller Komplexität.**
- Ausschließlich ChatGPT Web; keine eigene KI, kein externer KI-Dienst, keine API-basierte Modellausführung, kein eigener Backend-Server und keine separate Agentenplattform.
- Eine gemeinsame Workflow-Engine und ein konsolidierter ChatGPT-Adapter. Keine vorgegebenen Agentenrollen, kein erzwungenes Supervisor-Verfahren; normale Chat-Nachrichten und Antwortweitergaben benötigen kein strukturiertes Agentenprotokoll. Technische Vertragsdaten nur wo für eine ausdrücklich konfigurierte Funktion erforderlich.
- Globale Einstellungen → Workflow → Gruppe/Untergruppe → Chat → Schritt, soweit sinnvoll. Spezifischere Einstellungen überschreiben übergeordnete Standardeinstellungen innerhalb zulässiger Berechtigungen.
- Nutzer können normale und temporäre Chats wählen; ausschließlich nativ verfügbare und autorisierte Funktionen verwenden. Keine Umgehung von Login, Limits, Zugriffsrechten oder verpflichtenden persönlichen Freigaben; keine privaten Endpunkte oder versteckten Denkprozesse voraussetzen.
- Ganze Workflows, Teilstrukturen und Gruppen konfigurierbar, portabel, einzeln ausführbar. Endlose Durchläufe nur ausdrücklich gewählt; Notstopp jederzeit möglich.
- Gesprächsinhalte und Arbeitsergebnisse grundsätzlich in ChatGPT/Space belassen. Nur notwendige technische Zustände und Konfiguration dauerhaft speichern, Übergabeinhalte vorübergehend verarbeiten.
- **Einfach beginnen, beliebig erweitern.** Eine Oberfläche, eine editierbare Einstiegsvorlage, progressive Offenlegung, hell/dunkel/System.
- Zusätzlich bestätigter Nutzerauftrag: deutsche und englische Oberfläche mit einem gemeinsamen Textkatalog und gespeicherter Sprachwahl (Task 11).
- Zusätzlich bestätigter Nutzerauftrag: Studio ist das einzige Produkt; Root-Metadaten, CI, Paketierung, Release und Dokumentation darauf konsolidieren (Tasks 12/13).
- Bestehendes analysieren, Bewährtes wiederverwenden, Redundanzen konsolidieren und nur tatsächlich Fehlendes selbst entwickeln. Nicht mehr benötigten Altcode vollständig entfernen; Lizenz-/Herkunftsnachweise erhalten.
- Geeignete reproduzierbare Code-, Funktions- und Integrationstests genügen als Entwicklungsnachweis. Live-Browserprüfung ergänzend; nicht erfolgte Prüfungen nicht als bestanden ausgeben.
- Kein produktiver Versand, keine Freigabe und kein externer Zugriff durch die Tests. Browser-Fakes und synthetische Chats nutzen.
- Planentscheidungen gelten als technische Vorschläge, nicht als zusätzliche Produktanforderungen. Eine nachweislich einfachere vollständige Lösung darf sie ersetzen; Tests und Plan dann konsistent aktualisieren.

## Review Focus

1. Ein ausdrücklich neu anzulegender Chat hat noch keine URL; ein ungültiger bestehender Chat dagegen ist ein echter Blocker. (Task 2, 6.)
2. Nach Pause/Notstopp oder manueller Eingabe eintreffende asynchrone Rückmeldungen dürfen keinen weiteren Versand, Reload oder unerwarteten Chatwechsel auslösen. (Task 5, 6, 9.)
3. Ein langsamer, unvollständiger Export oder ein geschlossener temporärer Chat darf nicht als vollständiger Kontext gelten. (Task 7, 9.)
4. Zwei ausgewählte Zweige oder Workflows dürfen dieselbe physische Unterhaltung nicht gleichzeitig mit Nachrichten belegen; alte Wiederholungsereignisse dürfen keinen neuen Zyklus freigeben. (Task 3, 5.)
5. Importierte Konfigurationen, fremde Antworttexte und verspätete KI-Vorschläge dürfen keine Berechtigungen erhöhen oder stillschweigend Workflows ausführen. (Task 2, 8, 10.)

---

## 0. Ist-Stand und Architekturentscheidungen

| Geprüfter Bereich | Vorhanden / dokumentiert | Konsequenz für die Umsetzung |
|---|---|---|
| `orchestrator/pipeline.js` | 1.337 Zeilen; ALL/ANY, RESULT-Pfade, Gruppen, Events, Ressourcen, `promptSources`, Versions-/Zustelllogik. `repeatCount` begrenzt auf 32; positive Agentenbudgets zwingend; Schritt-DAG. | Kern erhalten. Explizite Schleifen, optionale Limits, Zeitbedingungen und neue Chatziele ergänzen. Nicht zusätzlich einen DAG-Executor bauen. |
| `core.js`, `store.js` | `Core.apply(saved, action)`; `Store.run(action)`, `inspect(callback)`, `onChange(callback)`; `navigator.locks`, `orchestrator.v1`. | Bestehende atomare Zustandsgrenze weiterverwenden. Migration und Datenminimierung zentral. |
| `preferences.js` | `resolve`, `verify`, `checkDelivery` für model/effort; separate Ausführungsvererbung in Pipeline. | Ein gemeinsames Vererbungsmodell; Picker-Verifikation erhalten. |
| `browser-runner.js`, `browser-worker.js`, `browser-page.js`, `browser-binding.js`, `picker.js` | Reservierung, Browser-Driver, Service Worker, Beobachtung, bestehender Handoff, nativer Picker. `start(id,{onlyStep,...})` vorhanden. | Eine gemeinsame Browser-Anbindung erweitern. Bestehende Zustell-/Pausenprüfungen nicht blind löschen. |
| `visual-workflow.jsx`, `visual-workflow-model.mjs`, `visual-workflow-sources.jsx`, `workflows-ui.js` | React Flow, Dagre, `placeSteps`, `copyGroup`, Undo/Redo, Drag-and-drop, Status, UI-Brücke. | Existierende Funktionen übernehmen und vereinheitlichen; Formular-Doppelungen entfernen. |
| `docs/orchestrator/studio-implementation-0.3.1.md` | Dokumentierte 428 Node-Tests, 42 gezielte Integrations- und 10 Modelltests; reale Browserprüfung offen. 92 PASS / 60 PARTIAL / 20 BLOCKED im alten 172-Punkte-Katalog. | Alte Ergebnisse als historische Evidenz behandeln. Neuer Testlauf erforderlich. Keine Annahme, dass eine dokumentierte Funktion live verifiziert ist. |
| `docs/orchestrator/picker-provenance.md` | Modell-/Thinking-Teile eines früheren Exporter-Stands integriert. | Neu bereitgestellte Datei (anderer SHA-256) aufnehmen, relevante Teile vergleichen; nicht vollständiges Userscript in Laufzeit laden. |

Quellen: [Workflow-Dokumentation](https://github.com/ErpeUser/chatgpt-web-orchestrator/blob/main/docs/orchestrator/workflows.md), [Implementierungsbericht](https://github.com/ErpeUser/chatgpt-web-orchestrator/blob/main/docs/orchestrator/studio-implementation-0.3.1.md), [Picker-Herkunft](https://github.com/ErpeUser/chatgpt-web-orchestrator/blob/main/docs/orchestrator/picker-provenance.md), [package.json](https://github.com/ErpeUser/chatgpt-web-orchestrator/blob/main/package.json).

### Gewählter Ansatz

- **Gezielte Weiterentwicklung:** vorhandene Funktionen durch Tests absichern, gemeinsame Mechanismen konsolidieren, nur Lücken implementieren. Bevorzugt; reduziert Risiko und Eigenentwicklung.
- **Neuentwicklung des Studio:** würde bestehende Queue-, Graph-, Picker- und UI-Arbeit unnötig wiederholen. Nur einzelne Komponenten ersetzen, wenn der konkrete Vergleich einen einfacheren vollständigen Ersatz ergibt.
- **Einbindung eines ganzen externen Agentenframeworks:** nicht passend, weil die eigentliche KI in ChatGPT Web verbleibt und das Studio lediglich orchestriert.

### Technische Entscheidungen für diesen Plan

- Den vorhandenen `agents`/`steps`-Graph als kanonisches Konfigurationsmodell weiterentwickeln. Ein Chat ist eine Bindung, ein Schritt eine Aktivierung, eine Gruppe eine Menge verschachtelter Schritte. Keine neuen fachlichen Knotentypen.
- Zyklische Abläufe als explizite Wiederholungsbereiche darstellen; innerhalb eines Durchlaufs weiterhin eindeutige Abhängigkeiten. Rückkanten im Editor drücken die Wiederholung aus, nicht eine unauflösbare Warteabhängigkeit. Nutzer sollen A→B→C→A ebenso wie Gruppenzyklen visuell modellieren können.
- `null` ist in explizit gewählten Limitfeldern unbegrenzt; fehlende Werte bleiben dokumentierte Standardwerte. Bestehende numerische Limits nicht stillschweigend aufheben.
- Für Zeitpunktsteuerung persistierte UTC-Zeitpunkte und Intervalle in Millisekunden nutzen. Uhrzeit-Eingaben lokal anzeigen; Intervalle sind verstrichene Zeit, keine Garantie sekundengenauer Aktivierung bei Browser-Suspend. Keine unkontrollierten Nachholbursts.
- Dasselbe Chat-Ziel innerhalb eines Workflows über eine gemeinsame Agentenbindung verwenden. Falls ein Chat in mehreren Workflows verwendet wird, dieselbe physische Bindung global serialisieren; kein zweiter Lock-Mechanismus. Ein nicht auflösbarer Konflikt blockiert nur die betroffene Arbeit.
- Neue Chats zuerst als Erstellungsabsicht modellieren. Temporäre Bindungen sind dokument-/tabbezogen, nicht automatisch dauerhaft wiederauffindbar. Wenn der Tab verloren ist, nur mit nachweisbarem Kontext fortsetzen.
- Grafische Konfiguration, Import und KI-generierte Konfiguration nutzen dasselbe Modell; keine zusätzliche MCP-Implementierung in diesem Plan.

## 1. Dateistruktur und Verantwortlichkeiten

| Datei / Bereich | Verantwortung |
|---|---|
| `PROJECT_VISION.md`, `references/chatgpt-exporter/*`, `docs/orchestrator/source-audit.md` | Soll-Zustand, Originalreferenz, konkrete Quellen-/Lizenzprüfung. |
| `orchestrator/core.js`, `store.js`, `pipeline.js` | Normalisierung, technische Zustandsübergänge, Planversion, Reservierung, Abhängigkeit, Wiederholung, Persistenz. |
| `orchestrator/preferences.js` | Gemeinsame Einstellungen, Vererbung und tatsächliche Auswahlprüfung. |
| `orchestrator/browser-binding.js`, `browser-worker.js` | Bindungsidentität, Tab-/Dokumentzugriff, ein Driver, Start-/Weckereignisse. |
| `orchestrator/browser-page.js`, `picker.js`, `platforms.js` | Native UI-Zustände, kontrollierte Interaktion, Chat-/Projekt-/Picker-Funktionen, Quellenlese- und Dateiübergabe. |
| `orchestrator/browser-runner.js` | Ablauf zwischen Graph und Browser, Startumfang, Zeitbedingungen, Unterbrechung, Zustimmungsrouting, Handoff. |
| `orchestrator/visual-workflow-model.mjs`, `visual-workflow.jsx`, `visual-workflow-sources.jsx` | Gemeinsamer visueller Editor und portables Graphmodell. |
| `orchestrator/workflows-ui.js`, `ui.js`, `index.html`, `styles.css`, `visual-workflow.css`, `theme.css` | Bestehende UI-/Store-Brücke und konsolidierte Oberfläche. Nicht zwei Editoren behalten. |
| `tests/orchestrator-*.test.js`, `tests/studio-*.test.js`, `tests/visual-workflow-model.test.mjs`, `tests/workflow-studio-*.test.js`, `tests/browser-*.fixture.*` | Vorhandene Testharnesses erweitern; keine zweite Testplattform. |
| `scripts/package-orchestrator.mjs`, `scripts/verify-orchestrator-release.mjs`, `scripts/orchestrator-acceptance-policy.json` | Installierbares Paket, echte Evidenz, Aktualisierung der Prüfmatrix. |
| `docs/orchestrator/{workflows,install,permissions,rollover,picker-provenance,source-audit}.md`, `docs/USER_MANUAL.md`, `docs/ARCHITECTURE.md`, `README.md` | Aktuelle Dokumentation, Handbuch und Veröffentlichung. Bestehende Quellen konsolidieren. |

Dateinamen bestehender Module sind bewusst beibehalten. Nur bei nachgewiesenem Nutzen ein kleines Modul auslagern und Manifest/Bundle/Tests in derselben Aufgabe aktualisieren.

## 2. Ausführung in vier eigenständig prüfbaren Teilplänen

A. Gemeinsames Daten- und Ausführungsmodell (Tasks 1–5). B. ChatGPT-Web-Adapter und technische Recovery (Tasks 6–9). C. Einheitliche visuelle Oberfläche (Tasks 10–11). D. Konsolidierung, Handbuch, Release (Tasks 12–13). A ist Voraussetzung für B; B und C teilen die Schnittstellen aus A; D prüft die integrierte Gesamtlösung. Jede Phase endet mit `npm test` und aktualisierten Spezifikationsbelegen; bei Codeänderungen zusätzlich Paketprüfung. Kein Big-Bang-Refactoring.

### Gemeinsames Testvorgehen

In Core-Tests das bereits vorhandene `runner(config)`-Muster nutzen: `run(type, fields)` ruft `Core.apply` auf und serialisiert den Zustand; `reserve`, `send`, `snapshot` sind vorhandene Hilfen. Browser-Runner-Tests erweitern `fixture(steps, options)` mit kontrollierbarer Uhr und Driver-Fakes; `h.runner`, `h.sent`, `h.reply`, `h.observations`, `h.state`, `h.create` existieren. Neue Testhilfen (z. B. `h.advance(ms)` oder `h.calls`) im selben Fixture implementieren. Assertions unten sind die minimalen erwarteten Testkörper bzw. klar benannte Testszenarien; bei echten bestehenden APIs deren genaue Rückgabeform benutzen. Keine Fakes als Live-Nachweis ausgeben. Vor jedem Task den konkreten betroffenen Code lesen. Falls der neue Test bereits grün ist, nur fehlende Assertions ergänzen statt funktionierenden Code neu zu schreiben.

Für alle Code-Tasks: Tests zuerst rot ausführen (oder vorhandenes Verhalten nachweislich grün bestätigen), minimal implementieren, gezielte Tests grün, `npm test` spätestens am Phasenende, `git diff --check`, dann kleiner Commit. Bei einem Fehler in der Baseline nicht einfach die Erwartung ändern.

---

# Teilplan A – Gemeinsamer Workflow-Kern

### Task 1: Ausgangsstand, Referenzen und Wiederverwendung sichern

**Files:** `PROJECT_VISION.md`, `references/chatgpt-exporter/ChatGPT-Exporter-3.1.0-DE.txt`, `references/chatgpt-exporter/README.md`, `docs/orchestrator/source-audit.md`, `docs/orchestrator/picker-provenance.md`, `docs/orchestrator/universal-acceptance.md`; bestehender Plan nur für nachgewiesene Präzisierungen. Keine Produktcodeänderung.

**Interfaces:** Dokumentierte Baseline und Referenzquelle für alle weiteren Tasks. Vorhandene APIs unverändert.

- [x] **Step 1:** Auf Arbeitsbranch starten; `git status --short`, `git rev-parse HEAD`, `git rev-parse HEAD^{tree}` protokollieren. Falls neuerer Stand, Unterschiede zum oben genannten Tree prüfen.
- [x] **Step 2:** `npm run deps:studio`, `npm test`, `npm run package:orchestrator`, `npm run gate:orchestrator` ausführen. Test- und Paketbefunde mit Exitcode dokumentieren. Der erste Baseline-Gate bricht mit Exit 2 wegen fehlendem ZIP ab. Paket → `python -B scripts/archive-orchestrator.py` → Gate wurde anschließend ausgeführt: ZIP-Erstellung Exit 0, Gate Exit 2 am GNU-tar-ZIP-Leser; eine separate lesende ZIP-Prüfung bestätigt die 30 Quelldateien. Daraus keine Browserbewertung ableiten; portable Gate-Ausführung und aktuelle Katalog-/Archivbindung gehören in Tasks 12/13. Nichts als bestanden markieren, was nicht geprüft wurde.
- [x] **Step 3:** Bereits eingecheckten Master-Prompt und bereitgestellte Exporter-Referenz in den vorgesehenen Repo-Pfaden verifizieren; `sha256sum references/chatgpt-exporter/ChatGPT-Exporter-3.1.0-DE.txt` muss `c3df2b5c09f7d931aead41bb672cda0daa548cd644fecab18069b40f9780a1d4` liefern. Abgleich mit früherer Picker-Quelle, Lizenznachweise prüfen. Referenz bleibt außerhalb des Extension-Bundles.
- [x] **Step 4:** Quellenmatrix dokumentieren: für jede größere Lücke vorhandenen eigenen Code, geeignete externe Implementierung, Lizenz, tatsächlichen wiederverwendbaren Teil, Abweichungen und Entscheidung. Beginne mit YOLO, Exporter, Prompt Stacker, React Flow/Dagre. Externe Recherche gezielt vor neuen Abhängigkeiten; keine Abhängigkeit nur aufgrund Popularität übernehmen.
- [x] **Step 5:** Vision-Abschnitte 1–20 gegen bestehende Tests und alte 172 Kriterien abgleichen, vorhandene Funktionen als vorhanden/teilweise/offen kennzeichnen. Alte, nicht mehr passende Produktannahmen identifizieren (z. B. Pflichtbudget, ausschließlich bestehende Chat-URLs, 32er-Grenze, erzwungene Ergebnisverträge für einfache Chats). Historische Nachweise nicht als aktuelle Ergebnisse umdeuten. Die zentrale [Abdeckungsmatrix](../../orchestrator/universal-acceptance.md) enthält vorhandene Testbelege, alle T001–T172 und die vier reproduzierten Lücken; keine zweite Matrix anlegen. `git diff --check`.
- [x] **Step 6:** Nur tatsächlich geänderte Referenz-/Abdeckungsdokumente und diesen gezielt präzisierten Plan stagen; `git diff --cached --quiet` prüfen, als `docs: anchor studio vision and source provenance (#6)` committen. Bereits eingecheckte Referenzen verifizieren, nicht erneut kopieren oder einen leeren Commit erzwingen.

### Task 2: Ein Konfigurationsmodell, Chatziele und Einstellungsvererbung

**Files:** Modify `orchestrator/pipeline.js` (normalize, preferenceLayer, executionFor, routeAvailable), `core.js`, `preferences.js`, `store.js`; Test `tests/orchestrator-preferences.test.js`, `tests/orchestrator-pipeline.test.js`, `tests/orchestrator-store.test.js`.

**Interfaces:** Extend `Core.apply(saved, {type:'pipeline/validate', plan, now}) -> {state, issues: Issue[]}` (read-only, no confirmation); `Issue={code:string,path:string,message:string,severity:'ERROR'|'PENDING'}`. `pipeline/add`, `preview`, `update`, `restore` call the same normalizer. `agent.target={kind:'EXISTING',url:string}|{kind:'NEW',projectUrl?:string,projectName?:string}`. Existing `agent.url` migrates to EXISTING; new target has no fake chat ID. `step.action?:'SEND'|'OBSERVE'` (default SEND); OBSERVE accepts an existing binding without mandatory prompt, `observeWhen?:'NEXT_COMPLETED'|'CURRENT_COMPLETED'` (default NEXT_COMPLETED; current answer only when explicitly selected). Use the same step, not a specialized agent role. Runtime `agent.binding={url?:string,tabId?:number,documentId?:string,visitId?:string}`; durable URL only for regular chats. `Preferences.resolve({global,project,groups,agent,task,locked})` remains public, adds `execution`, `chatType:'REGULAR'|'TEMPORARY'`, `approval:{mode:'MANUAL'|'ALLOW'|'DENY'|'DELEGATE',agentId?:string}`, `autoHandoff`, `resumeOnRestart`, `helperChatType`, `helperDisposition:'KEEP'|'CLOSE'|'REUSE'`, optional `temporaryPersonalization:'PERSONALIZED'|'UNPERSONALIZED'`, `helperTemporaryPersonalization` with the same values (only if native options exist), `approval.includeVisibleThinking?:boolean`, `delayMs?:number`, `recovery:{reload?:boolean,maxReloads?:number}`. Nested configurable fields inherit individually, no automatic widening of permissions. Preserve existing `model`, `effort`, fallback and explicit locked values. `groups` outer to inner. Defaults MANUAL approval, REGULAR chat, no implicit restart or auto-handoff unless configured; new chat generation only when started. `null` as value means inherited unless specifically documented as unlimited in Task 3.

- [x] **Step 1 (red):** Add tests: nested overrides resolve each field independently; false/zero are not treated as absent; locked permissions cannot be expanded. Existing `url` migrates; `NEW` with no URL returns no ERROR, absent/malformed EXISTING URL yields ERROR; unknown dependency, group ancestry cycle, missing delegate and conflicting project choices fail; validate is non-mutating; an OBSERVE step with no prompt validates, a SEND without any source fails; a zero reload limit and disabled visible-thinking transfer override inherited values. Example assertions:

```js
assert.equal(Preferences.resolve({global:{model:'A',execution:'AUTO'},groups:[{model:'B'}],agent:{model:'C'},task:{effort:'high'}}).model,'C');
assert.equal(Preferences.resolve({global:{autoHandoff:true},agent:{autoHandoff:false}}).autoHandoff,false);
assert.equal(Core.apply(undefined,{type:'pipeline/validate',plan:newChatPlan,now:1000}).issues.some(i=>i.severity==='ERROR'),false);
assert.equal(Core.apply(undefined,{type:'pipeline/validate',plan:badExistingPlan,now:1000}).issues.some(i=>i.severity==='ERROR'),true);
```

Construct `newChatPlan` and `badExistingPlan` from existing `plan()` fixture with first agent target NEW or EXISTING without URL. Run `node --test tests/orchestrator-preferences.test.js tests/orchestrator-pipeline.test.js tests/orchestrator-store.test.js`. Expected: new schema/vererbung cases fail before change.
- [x] **Step 2:** Extend one `resolve` and reuse for execution, chat type, approval and recovery. Keep native model verification restricted to model/effort. Migrate old configuration in one load/normalization boundary. Runtime identity and plan intent must not drift; keep stable old URL projections only if actually needed by existing API consumers and derive them from binding. Reject illegal mixed temp/project mode only when actually unsupported by native UI (Task 6).
- [x] **Step 3:** Make validation distinguish structural ERROR from pending creation or availability check. Do not query browser or create chats during validation. An explicit existing chat with valid URL but unavailable on the account is resolved as a runtime blocker in Task 6, not guessed here. Prevent prototype-key injections using existing identifier handling/own properties. Test invalid imported plans without side effects.
- [x] **Step 4:** Repeat targeted command; all new and existing affected tests PASS. `git diff --check`; commit `refactor: unify plan validation and settings`.

**Umsetzung / Nachweis — Issue #7, 10.12.2026:** `Preferences.normalize` prüft alle konfigurierbaren Felder; `Preferences.resolve` löst sie einschließlich `approval`/`recovery` feldweise auf. Bestehende `execution`-/`groupExecution`-Felder bleiben Editor-Kompatibilitätseingaben desselben Resolvers, ohne zweiten Ausführungs-Merge. `plan.agents[].target` bleibt Absicht, `binding` hält die technische Zuordnung; `url`/`chatId` werden daraus abgeleitet und bei Änderung, Rollback und Handoff konsistent gehalten. Mehrere NEW-Ziele benötigen keine erfundene Chatkennung. Modell/Effort-Locks bleiben exakt; neue Automatisierungs-, Übertragungs- und Recovery-Locks sind Obergrenzen: false/0 wirken restriktiv, Reload-Limits werden minimiert, widersprüchliche Freigabemodi ergeben MANUAL. Eine Erlaubnis erzwingt keine Automatisierung. KI-Änderungen dürfen diese Grenzen, NEW-Ziele und OBSERVE-Absichten nicht erweitern.

**Prüfstand:** Erster vorgeschriebener RED-Lauf 15/24 bestanden, 9 erwartete Fehler, Exit 1. Abschließender gezielter Befehl aus Step 1: 34/34, Exit 0; `npm test`: 447/447, Exit 0; `git -c core.whitespace=blank-at-eol,blank-at-eof,space-before-tab,cr-at-eol diff --check`: Exit 0. Die aktuelle Abgrenzung steht in der [Abnahmematrix](../../orchestrator/universal-acceptance.md#task-2--issue-7--konfiguration-und-validierung). NEW ohne Bindung und OBSERVE sind strukturell gültig, bleiben im bisherigen Sendepfad aber inaktiv; ihre Aktivierung, native Verfügbarkeit und Erstellung folgen in Tasks 3/6/7. Diese Codebelege enthalten keine Live-Browserfreigabe. Unabhängiger Review erfolgt durch die Task-Koordination.

### Task 3: Universelle Ausführungslogik, Wiederholungen und optionale Grenzen

**Files:** Modify `pipeline.js` (repeatCount, normalize, inspect, advanceCycles, archiveRun, restoreConsumption, reservations), `core.js`; notwendige Aufrufer-/Editor-Anschlüsse in `browser-runner.js`, `visual-workflow-model.mjs`, `visual-workflow.jsx`; Test `tests/orchestrator-pipeline.test.js`, `tests/workflow-studio-invariants.test.js`, `tests/orchestrator-pipeline-recovery.test.js`.

**Interfaces:** `agent.budget:number|null` (new agent without configured budget defaults to no budget limit; preserve migrated numeric budgets), `step.repeat:number|null`, `plan.groupRepeats[group]:number|null`, `plan.repeat:number|null` (null explicit unlimited; missing repeat=1). `plan.concurrency:number|null`, optional `groupLimits[group]`. Existing `repeatWhile`, `groupRepeatWhile`, result route and ALL/ANY retained. Root repeat uses same cycle mechanism as groups. `pipeline/view` keeps `ready`, `steps`, metrics, adds nullable budgetRemaining when unlimited. Use canonical physical binding for lock; `agent.id` only fallback for yet unbound NEW. Existing `resources` and atomic store used for cross-pipeline arbitration. Archive only bounded technical history, not response bodies. OBSERVE steps wait for the configured current/next observed complete reply and consume no send budget. A physical chat may be read without dispatching a prompt; observe-only completion cannot fabricate a send receipt.

- [x] **Step 1 (red):** Tests: `repeat:40` validates; explicit `repeat:null` advances beyond 32 without exhausted finite budget; finite limit 2 stops exactly after 2 successful rounds; result route STOP ends unlimited cycle; nested ALL/ANY and root loop reset correctly; independent branch continues when one is blocked; stale prior-cycle result/event not accepted; OBSERVE completes on the next distinct reply without send or budget consumption (an older completed reply requires CURRENT_COMPLETED); same physical chat in two steps/active pipelines cannot have two open reservations. Use existing `runner` and `send` helpers, with explicit result routes via `run('result',{ticket,outcome:'SUCCESS',proof:'fixture',output:{route:'continue'},confirmed:true})`.

```js
const p=plan(); p.steps=[{id:'one',agent:'author',prompt:'Continue',repeat:null,repeatWhile:'continue'}]; p.agents[0].budget=null;
const h=runner(p);
for(let i=0;i<35;i++){
  const t=h.reserve('one'); h.send(t);
  h.run('result',{ticket:t,outcome:'SUCCESS',proof:'fixture',output:{route:'continue'},confirmed:true});
}
assert.deepEqual(h.run('view').ready,['one']);
```

Use a final route `stop` to assert `ready=[]`. Run `node --test tests/orchestrator-pipeline.test.js tests/workflow-studio-invariants.test.js tests/orchestrator-pipeline-recovery.test.js`. Expected: null/40 limits and new cases fail in baseline.
- [x] **Step 2:** Extend existing repeat/budget helpers; remove hard-coded 32 ceiling only for intentional workflow repetitions. Technical retry limits remain finite. Use explicit condition on `null`, not Infinity in stored JSON. Root repeat delegates to same group-cycle behavior; a successful cycle counts once; failures do not become success. Retain the current version/generation/ticket checks.
- [x] **Step 3:** Reuse ownership/resource check for physical chat serialization across workflows; allow shared configuration where it is safe, never simultaneous sends in the same conversation. A user pause or unbound temporary chat must not leak a lock forever. Tests cover release, replace and restore.
- [x] **Step 4:** Keep technical history bounded (proposal: 200 completed event records per workflow, current open jobs kept separately); preserve aggregate counts and consumption without retaining every past body. Validate existing numeric limits remain unchanged on migration.
- [x] **Step 5:** Re-run targeted tests, PASS; commit `feat: support composable continuous workflows`.

**Umsetzung / präzisierte Schnittstellen — Issue #8, 10.12.2026:** `plan.repeatWhile:{step,equals}` steuert die Root-Route entsprechend `groupRepeatWhile`; der private Scope `$workflow` verwendet ausschließlich die bestehende Zykluslogik und ist keine zulässige Nutzer-Gruppenkennung. Fehlendes Budget bzw. fehlende Parallelitätsgrenze ergibt `null`; fehlende Wiederholung bleibt 1, ausdrückliches `null` unbegrenzt. Numerische Bestandsbudgets und endliche technische Wiederholungsversuche bleiben erhalten. KI-Vorschläge dürfen endliche Grenzen nicht durch `null` erweitern.

Physische Ansprüche verwenden kanonische Chat-/Dokumentidentität im vorhandenen atomaren Store. Nachweislich nie gestartete RESERVED-Arbeit wird bei Pause suspendiert; `copy` und Ansichten erwerben keine Sperre. Ein mutierendes `control READY` oder `reserve` darf dieselbe weiterhin gültige Reservierung ohne zweite Belastung zurückholen, sobald kein anderer aktiver Anspruch besteht. WORKING/SUBMITTING/UNKNOWN bleibt geschützt. Der nötige schmale Runner-Anschluss erhält die tatsächlich beobachtete Prepare-URL und reicht die native Handoff-Zielidentität an Begin/Zustellbeleg weiter; die letzte Autorisierung prüft denselben Anspruch. Keine Selektoren und kein zweiter Binder wurden ergänzt.

`pipeline/view.observeReady` trennt lesende Arbeit vom bisherigen Sendepfad. `pipeline/observe` aktiviert mit Snapshot/physischer Bindung, `pipeline/observed` meldet unter eigenem `observationTicket` eine vollständige Antwort mit `replyId` und monotoner `replySequence`. Cursor/Epoch bleiben über Zyklen/Restore erhalten; Pause und Neubindung entwerten alte Beobachtungstoken. Dabei entstehen weder Sendeticket/-beleg noch Budgetverbrauch. Archive und detailliertes Verbrauchsledger sind jeweils auf 200 Einträge begrenzt; Aggregate, Sequenzcheckpoints und offene Vorgänge erhalten die Nicht-Erstattungsregeln. Archivierte Datensätze enthalten technische Metadaten statt Antwortkörpern.

**Historischer Implementiererstand vor Review:** Der vorgeschriebene RED-Lauf ergab 62/65, 3 erwartete Fehler, Exit 1; danach zusätzliche RED/GREEN-Slices für Root-Zyklen, Ledger, Sperren, Handoff-Ziele, Beobachtung und Editor-Kopie. Die 131/131 der sieben betroffenen Suiten und 485/485 bei `npm test` (je Exit 0) gehören zum initialen Commit `0b2c46108e870ef790b4d6c64883e11e1f84233e`. Die dortige erste Vollsuite hatte ausschließlich eine überholte exakte Metrik-Erwartung (484/485); diese prüft nun auch `observed:0`. Diese Zahlen sind keine Verifikation der anschließenden Review-Korrekturen.

**Abgeschlossener Task-3-Prüfstand:** Nach einer Korrekturrunde wurden Spezifikation und Codequalität unabhängig freigegeben. Die Koordination führte auf dem finalen Baum erneut `npm test` aus: **504/504, Exit 0**. Der veröffentlichte Commit [`b7acbdafc2f025e209ef8305e5f58c64fe26a42c`](https://github.com/ErpeUser/chatgpt-web-orchestrator/commit/b7acbdafc2f025e209ef8305e5f58c64fe26a42c) enthält den unabhängig geprüften Baum `73e47cd6b18782ef67b06f1cc9d9de9fb7e46bc0`; [Issue #8](https://github.com/ErpeUser/chatgpt-web-orchestrator/issues/8) ist abgeschlossen. Native OBSERVE-Anbindung und vorübergehende aktuelle Antwortdaten folgen Tasks 6/7. Task 3 erhält die vorhandenen numerischen Formulare/Modellkopien einschließlich `null`-Roundtrip; vollständige sichtbare Bedienung aller neuen Optionen bleibt Task 11 / Issue #16. Keine Live-Browserfreigabe.

### Task 4: Zeitbedingungen und wiederkehrender Start

**Files:** Modify `pipeline.js` (inspect, cycle timing), `browser-runner.js` (tick/start), `browser-worker.js` (wake/alarms), `launch.js` if necessary; Test `tests/orchestrator-pipeline.test.js`, `tests/studio-browser-runner.test.js`, `tests/studio-browser-worker.test.js`.

**Interfaces:** `step.delayMs?:number` (effective inherited delay defaults to 0) after configured trigger prerequisites are fulfilled; `plan.groupTriggers?:Record<string,{needs:Edge[],join?:'ALL'|'ANY',delayMs?:number}>`, where `Edge` selects exactly one existing `step` or `group`, with existing `on` and optional `equals`; group RESULT requires `resultStep` naming a member of that group and `equals` naming its route. A group entry gate applies once per cycle; a step may depend on a group exit after the final applicable cycle. Reuse the same eligibility/dependency logic, not a separate group engine. `plan.schedule?:{startAt:number,intervalMs?:number}` in epoch ms, manual/scheduled start separately enabled. `pipeline/view(now)` supplies `readyAt?:number` per waiting step, `nextWakeAt?:number` overall. `Runner.tick()` checks due times using injected `now`; no new timer service. Persist due marker/last scheduled run id so restart doesn't duplicate. User stop disables pending recurrence.

- [x] **Step 1 (red):** Extend fixture clock with `h.advance(ms)`. Test answer completes at `t=1000`, successor `delayMs:5000` not eligible at 5999 but eligible at 6000; manual start with no dependencies uses actual activation time; ALL waits for latest selected prerequisite, ANY locks first valid trigger. Repeat cycle resets delay. A parallel group waits on a specified reply/result from another group, starts only after its configured group delay and releases its downstream edge only after the selected group completion/final cycle; ALL/ANY group gates use the same rules as step gates. Scheduled start never before deadline; repeated tick at same due time once; overdue suspended browser starts at most one due round and computes next future occurrence; stopped workflow never starts from pending schedule.

```js
assert.equal(viewAt(5999).ready.includes('after'),false);
assert.equal(viewAt(6000).ready.includes('after'),true);
```

`viewAt(t)` is `Core.apply(saved,{type:'pipeline/view',pipelineId:p.id,now:t})` for the same saved predecessor result. Run `node --test tests/orchestrator-pipeline.test.js tests/studio-browser-runner.test.js tests/studio-browser-worker.test.js`; expected FAIL for new time behavior.
- [x] **Step 2:** Add timing to the existing eligibility predicate, calculate from confirmed answer/result/event timestamps, not repeated polling time. Evaluate a group entry gate once per group cycle; do not reapply the group delay implicitly to every member. Explicit step delays may be combined with it. Reject negative, nonfinite or overflowed values. Keep waiting status and reason. Schedule wake from earliest due timestamp via existing worker wake and Chrome alarms; alarms are fallback, not exact precision when browser suspended.
- [x] **Step 3:** Start a fresh cycle when configured interval becomes due and prior scheduled run finished; no overlap of same scheduled run and no automatic start after stop. Use the same `start`/cycle machinery. Tests include resume after worker restart.
- [x] **Step 4:** Targeted PASS; commit `feat: add deterministic workflow timing (#9)`.

**Umsetzung / präzisierte Schnittstellen — Issue #9, 10.12.2026:** Schrittverzögerungen verwenden die vorhandene Einstellungshierarchie; ein ausdrückliches `step.delayMs:0` überschreibt geerbte Werte. Im bestehenden Pipeline-Zustand werden Aktivierungs- und erste passende Auslöserzeitpunkte für den aktuellen Schritt-/Gruppenscope gespeichert. ALL verwendet die späteste erforderliche Bestätigung, ANY verriegelt die erste passende Bestätigung. Gruppe und Schritt teilen dieselbe Abhängigkeitsprüfung. Ein Gruppeneintritt bezahlt seine Verzögerung einmal je Gruppenzyklus, verschachtelte Tore und ausdrücklich konfigurierte Schrittverzögerungen werden danach berücksichtigt. Gruppenausgänge warten auf den letzten erforderlichen Gruppen-/Untergruppenzyklus; `RESULT` prüft die Route des angegebenen `resultStep`. Ansichten lesen diese Zeitpunkte ohne Mutation. Änderungen und neue Zyklen verwerfen nur überholte Zeitbedingungen; Restore prüft gespeicherte Auslöser gegen die wiederhergestellten Ergebnis-/Ereignisnachweise.

`pipeline/start` aktiviert manuell. `pipeline/schedule` mit `enabled:true|false` schaltet einen vorhandenen Termin ausdrücklich ein oder aus; ohne `enabled` beansprucht dieselbe atomare Core-/Store-Aktion einen fälligen Termin. `Runner.start(id,{scheduled:true})` schaltet nur die Zeitplanung ein, der Standardstart bleibt manuell. Konfiguration und Import schalten keine Automatik ein. KI-Planvorschläge dürfen `plan.schedule` nicht ändern; eine bestätigte Nutzeränderung am Termin erfordert erneutes ausdrückliches Einschalten. `activation:{source:'MANUAL'|'SCHEDULE',at,cycle,scheduledAt?}` hält tatsächlichen Start und fälligen Terminslot auseinander. Root-Zähler bleiben monoton; konfigurierte Wiederholungen zählen relativ zur aktuellen Aktivierung. Jeder geplante Durchlauf hat auch bei `repeat:1` einen Root-Scope, damit frühere Ereignisse nicht erneut freigeben. Der vorhandene Reset-Helper bleibt für Task 5 nutzbar; eine Terminbeanspruchung ist kein ausdrücklicher Nutzerneustart.

Persistierte `nextAt`-/`lastStartedAt`-Marker verhindern doppelte geplante Starts im gemeinsamen Store. Verspätetes Aufwachen startet höchstens einen aktuellen Durchlauf und berechnet den nächsten zukünftigen Termin direkt; ein noch laufender Durchlauf wird nicht überlappt. Pause/Stop deaktivieren weitere Termine. `view.steps[].readyAt`, `view.nextWakeAt` und `view.schedule` liefern Wartegrund, Zeit und freigegebenen Terminstatus; der Runner reicht den nächsten Weckzeitpunkt an den vorhandenen Worker weiter. Ein kurzer Timer und ein benannter Chrome-Alarm sind ausschließlich Weckhinweise, die Fälligkeitsentscheidung bleibt im Core. Der bestehende periodische Alarm wird beim Start geprüft/neu angelegt. [Chrome-Alarme dürfen verspätet eintreffen und wecken ein schlafendes Gerät nicht](https://developer.chrome.com/docs/extensions/reference/api/alarms); neue Chrome-Persistenzflags und eine höhere Browser-Mindestversion werden nicht benötigt.

Die vorhandene Statusdarstellung zeigt den bestätigten Wartezeitpunkt. Bestehende Kopier-/Entfernungs-/Verschiebeoperationen erhalten Gruppenbedingungen, `resultStep`, Verzögerungen und Termin-Konfiguration einschließlich JSON-/Restore-Roundtrip. Vollständige sichtbare Eingabefelder und Gruppenkanten bleiben Tasks 10/11; es wurde keine zweite Oberfläche ergänzt.

**Historischer Implementiererstand vor Review (initialer Task-4-Commit `2e6cbb9`):** Gezielte RED/GREEN-Slices decken Aktivierung, 5999/6000-Grenze, ALL/ANY, Ereignisse, verschachtelte Gruppen, letzte Gruppenzyklen, Terminfreigabe, Store-/Runner-Konkurrenz, verlorene Worker-Alarme, Restore, Editor-Roundtrip und Änderungen während laufender Arbeit ab. Final: `node --test tests/orchestrator-pipeline.test.js tests/studio-browser-runner.test.js tests/studio-browser-worker.test.js tests/orchestrator-store.test.js tests/visual-workflow-model.test.mjs tests/orchestrator-pipeline-recovery.test.js tests/workflow-studio-invariants.test.js` — **175/175, Exit 0**. `node --test tests/orchestrator-acceptance.test.js` — **15/15, Exit 0**. `npm test` — **530/530, Exit 0**. Der erste Gesamtlauf war 529/530, Exit 1: ein alter Acceptance-Test betrachtete nach einer Bestätigung bei 1200 ms erneut den Zustand bei 1000 ms. Er prüft nun ausdrücklich, dass bei 1199 ms keine Freigabe und bei 1200 ms die erwartete Freigabe erfolgt. Alle vier geänderten Produktmodule bestehen `node --check`; der CRLF-bewusste Diff-Check besteht. Synthetische Core-/Store-/Runner- und VM-Worker-Belege, keine produktiven Chataktionen und keine Live-Browserfreigabe. Diese Zahlen gehören zur ersten Implementierung und prüfen die späteren Review-Korrekturen nicht.

**Abgeschlossener Task-4-Prüfstand:** Nach zwei unabhängigen Korrekturrunden sind Spezifikation und Codequalität freigegeben. Die Korrekturen sichern insbesondere den Zeitanker übersprungener Gruppen und die gemeinsame Auflösungsmemoisierung je Auswertung. Die Koordination prüfte den finalen Baum frisch mit `npm test`: **535/535, Exit 0**. Der veröffentlichte Commit [`e8272e2eecf1c3a635b1c336e2d92ffcca9b0123`](https://github.com/ErpeUser/chatgpt-web-orchestrator/commit/e8272e2eecf1c3a635b1c336e2d92ffcca9b0123) enthält exakt den geprüften Baum `2418a3cecad75b0b0e6da08cf73e5664a276da61`; [Issue #9 ist abgeschlossen](https://github.com/ErpeUser/chatgpt-web-orchestrator/issues/9#issuecomment-7583872582).

### Task 5: Teil-Ausführung, Änderungen, Pause und globaler Notstopp

**Files:** Modify `browser-runner.js` (`start`, `pause`, `tick`, `authorize`), `pipeline.js` (`control`, `preview`, `update`, reservation), `browser-worker.js` message handlers. Reuse the unchanged atomic `store.js`. Necessary existing callers: `browser-page.js`, `picker.js`, `launch.js`, `workflows-ui.js`, `visual-workflow.jsx`, `visual-workflow-model.mjs`, `index.html` and the clipboard boundary in `ui.js`. Test the existing Runner/Core/worker/model suites plus `tests/studio-picker-controls.test.js` and `tests/studio-control-actions.test.js`. The caller expansion closes authorization and Store-lock races at the actual native/UI boundary; it is not the Task-11 UI redesign.

**Interfaces:** Extend `Runner.start(pipelineId,{onlyStep?:string,stepIds?:string[],test?:boolean,autoHandoff?:boolean,supervisors?:string[]})`. `onlyStep` is compatibility alias normalized to `stepIds`; an omitted scope means whole workflow. UI expands group/selection into stepIds; selected manual steps are explicitly authorized, unselected steps cannot be newly dispatched. `Runner.stopAll()->Promise<void>`; `Runner.pause(id)` retained; `pipeline/control` adds optional `step` target and persistent global stopped state via `pipeline/stopAll`. `Runner.authorize(...)` checks current control generation and binding at every new side effect. Plan edits use existing revision/defer mechanism; stale proposal requires same validation and rebase/review, not silent overwrite.

- [x] **Step 1 (red):** `fixture` with three independent chats; `await h.runner.start('live',{stepIds:['first','third'],test:true}); await h.runner.tick();` assert only first/third sent and no later out-of-scope send. Missing prerequisites are reported, not silently auto-run outside selection. Explicit selected scope can resume or rerun a completed portion through a new execution cycle without erasing independent completed work. Add tests for pause between reserve and send, pause during prepare, notstop during pending reload, two workflows, reload callback after stop, manual draft, and stale AI revision.

```js
await h.runner.stopAll();
const count=h.sent.length;
await h.create().tick();
assert.equal(h.sent.length,count);
```

Run `node --test tests/studio-browser-runner.test.js tests/studio-runner-races.test.js tests/workflow-studio-invariants.test.js`; expected scope/stop failures.
- [x] **Step 2:** Generalize existing onlyStep filter to persisted scope. Include every path (new reservation, old reservation, handoff, schedule). Pause does not erase in-flight receipt; explicit restart required after emergency stop. Preserve user priority and existing `controlVersion`/ticket checks. Manual user turn is not a managed delivery; offer controlled continuation after the chat is free.
- [x] **Step 3:** Implement stopAll using immediate local cancellation plus durable stopped state checked before further writes/actions. Already dispatched ChatGPT actions cannot be undone. Changes at a safe boundary or controlled pause/resume, no mandatory live graph hot-swap. For model-generated updates use existing `preview/update`, reject stale base revision and changes exceeding approved scope.
- [x] **Step 4:** Targeted PASS; `npm test`; `npm run package:orchestrator`. Commit `feat: add scoped runs and global stop (#10)`.

**Abnahme A:** Fakes demonstrate one chat, two sequential chats, parallel join, nested repeating groups, condition-driven stop, timing, partial run and no further dispatch after stop. No real chat creation yet required.


**Umsetzung / präzisierte Schnittstellen — Issue #10, 10.12.2026:** `pipeline.execution:{stepIds:null|string[],test:boolean}` ist die dauerhafte Auswahl; `null` bedeutet den ganzen Workflow. `onlyStep` wird beim ausdrücklichen Start in `stepIds` übersetzt. Neue Reservierungen, zurückgebliebene LOADING-/RESERVED-Aufträge, Wiederherstellung, Handoff und letzte Autorisierung verwenden dieselbe Auswahl. Gewählte manuelle Schritte sind ausdrücklich freigegeben; fehlende Voraussetzungen werden angezeigt und nicht außerhalb der Auswahl gestartet. Bereits vollständig abgeschlossene Teilmengen und ganze ausgewählte Gruppen verwenden den vorhandenen Reset-Helper mit neuer Schritt-/Gruppenidentität; unabhängige Abschlüsse, laufende Tickets, Ansprüche und Verbrauch bleiben erhalten. Ein bereits versandter unabhängiger Auftrag kann nach Runner-Neukonstruktion weiterhin abschließen. Alte nur im Runtime-Speicher enthaltene `onlyStep`-Freigaben pausieren mit `LEGACY_SCOPE_REVIEW` bis zu einem ausdrücklichen Neustart.

`pipeline/control` unterstützt zusätzlich `step`; globale, Workflow-, Gruppen-, Schritt- und Agentensteuerung werden durch bestehende Core-/Store-Aktionen geprüft. `pipeline/stopAll` speichert `{automation:{stopped:true,version}}`, stoppt alle Workflows und deaktiviert Termine. `Runner.stopAll()` widerruft lokale Fortsetzungen sofort und schreibt den Core-Zustand außerhalb der seriellen Runner-Warteschlange. Ein alter Runtime-Schreibvorgang, zweiter Runner, Neustart oder automatischer Termin kann diesen Stopp nicht aufheben. Nur ein ausdrücklicher Nutzerstart bzw. ein erneutes Einschalten des betreffenden Zeitplans gibt die passende Ausführung wieder frei. Andere gestoppte Workflows bleiben gestoppt.

`Pipeline.canAct(state,pipeline,step)`, `Pipeline.canHandoff(state,pipeline,step)` und `Pipeline.controlKey(state,pipeline,step)` liefern die gemeinsame aktuelle Autorität. Der Schlüssel korreliert Pipeline/Schritt, Steuerungsgenerationen, Agentengeneration, Planrevision, Zyklusscope, Ziel/Bindung und wirksame Einstellungen. `Runner.authorize(ticket,url,operation='SEND',controlKey)` prüft zusätzlich den aktuellen Auftrag und die für PREPARE/SEND/OPEN/RELOAD/HANDOFF zulässige Phase. Jede native Fortsetzung liest nach eigenen Await-Grenzen frische Autorität; ein vorheriger Boolean reicht nicht. Die Core-Helfer sind auch für Task-6-Zielvorbereitung vor einer Sendereservierung verwendbar, ohne erfundenes Sendeticket oder Budgetverbrauch. Task 6 ergänzt den tatsächlichen ungebundenen Zielpfad.

Die Worker-/Seiten-Grenze überträgt ausschließlich serialisierbare Korrelationsdaten. Injizierter Seitencode fragt vor Änderungen über `studio/authorize` erneut beim Worker an; der Worker prüft Core-Zustand, aktuelle Tab-/Dokumentidentität und den laufenden Aufruf. Der bestehende Toolbar-Picker verwendet entsprechend `studio/pickerAuthorize` in `launch.js`. Native Picker- und Clipboard-Promises werden außerhalb des Store-Locks abgewartet. Die unmittelbar bevorstehende Clipboard-Ausgabe wird noch unter aktueller Autorisierung ausgelöst; eine bereits ausgegebene native Aktion wird nicht nachträglich als verhindert gemeldet. Modell-/Menü-/Composer-/Tab-/Reload-/Cleanup-Aktionen prüfen außerdem aktuelle Route und Nutzerentwurf. Neue manuelle Eingaben pausieren den betroffenen Chat bis zur ausdrücklichen Fortsetzung.

Bereits versandte normale oder Bootstrap-Aufträge dürfen in einem noch offenen Chat nach Pause/Stop weiter rein lesend abgeglichen werden. Dabei entstehen weder neue Tabs noch Reloads, Konfigurationen, Ersatzbindungen oder Folgeaufträge. Die Bootstrap-Quittung kann UNKNOWN nach SENT überführen; erst ein ausdrücklicher Neustart erlaubt die bestätigte Ersatzbindung und Fortsetzung. SUBMITTING/UNKNOWN bleiben gegen blinden Neuversand geschützt. Noch nie gestartete Ansprüche werden weiterhin nur mutierend zurückerworben und nur einmal berechnet.

KI-Vorschläge behalten Ursprungsrevision und reservierten `proposalControlKey`; `preview/update` prüfen `{proposal:{step,ticket,controlKey}}` innerhalb der vorhandenen KI-Befugnisgrenzen. Ein neuer Nutzerplan, geänderte Auswahl/Steuerung/Bindung/Einstellung oder bereits überholter Zyklus wird nicht als aktuelle Vorschlagsrevision umetikettiert. Zurückgestellte KI-Vorschläge werden vor Anwendung erneut geprüft; Restore verlangt dafür eine neue Freigabe. Neue Ergebnisse verwenden vorhandene strukturierte Codes/Pfade, unter anderem `STALE_REVISION`, `CONTROL_REVOKED`, `GLOBAL_STOPPED`, `OUTSIDE_SCOPE`, `STEP_PAUSED`, `MANUAL_INPUT` und `LEGACY_SCOPE_REVIEW`.

Die bestehende Editor-Auswahl wird in konkrete `stepIds` aufgelöst, einschließlich verschachtelter Gruppen. Auswahl-/Gruppenstart, Test, Schritt-/Gruppenpause und Fortsetzen sind an den vorhandenen Aktionen angeschlossen; ungespeicherte Änderungen blockieren neue Ausführung. Ein sichtbarer globaler Stopp bleibt auch während anderer UI-Arbeit erreichbar. Die vollständige gemeinsame Oberfläche und DE/EN-Texte bleiben Task 11.

**Prüfstand Task 5 vor unabhängigem Review:** Die drei ursprünglichen Reproduktionen schlugen auf `e8272e2` gezielt fehl und bestehen nun: pausiertes HUNG erzeugt **0 Reloads**, der neue Nutzerplan bleibt bei **Revision 2**, und ein enger Neustart versendet nur **first**. Vertikale RED/GREEN-Regressionsprüfungen decken Auswahl und Teilwiederholung, unabhängige spätere Quittung, zwei Runner und dauerhaften Stop, stale Prepare/Reload/Handoff, Nutzerentwürfe/-eingaben, Vorschlagsrevisionen, serialisierte Worker-/Seiten-/Toolbar-Autorisierung, UI-Aktionsdaten und den tatsächlichen Store-Lock bei wartendem Picker/Clipboard ab. Die erste betroffene Prüfung mit **226/226**, der erste Gesamtlauf mit **564/564** und der 30-Dateien-Paketbau waren erfolgreich, enthielten aber noch nicht die abschließende Korrektur des rein lesenden Bootstrap-Abgleichs nach Stop. Nach deren RED/GREEN-Prüfung wurde der eingefrorene Produkt-/Teststand erneut geprüft: elf betroffene Suiten **227/227**, `npm test` **565/565**, `npm run package:orchestrator` **30 Dateien**, jeweils **Exit 0**. CRLF-bewusster Diff-Check: Exit 0. Die genaue Befehlsauswahl ist im Task-Bericht hinterlegt. Synthetische Daten, tatsächliche Core-/Store-/Runner-/Page-/Picker-/Worker-/UI-Module, simulierte externe Browser-/Zeit-/Speichergrenzen; keine Live-ChatGPT-Prüfung. Unabhängiger Task-5-Review und Issue-Abschluss erfolgen anschließend durch die Koordination. Die Antwortkörper-Persistenzreproduktion bleibt Task 7.

**Abgeschlossener Task-5-Prüfstand:** Die ursprünglichen **565/565** bleiben Belege des initialen Commits `9768dc86009cc3c60763b24faf0b052c1b7cffe0`. Nach FIXROUND1 (tatsächliche Beobachtungsidentität weiterreichen; manuelle Eingabe dauerhaft bis zur ausdrücklichen Fortsetzung pausieren) sind Spezifikation und Codequalität unabhängig freigegeben. Die Koordination prüfte den finalen Baum frisch mit `npm test`: **569/569, Exit 0**, und Paketbau: **30 Dateien, Exit 0**. Veröffentlicht als [`b91ce7d8b274beebbbded577b6a560fbb8313910`](https://github.com/ErpeUser/chatgpt-web-orchestrator/commit/b91ce7d8b274beebbbded577b6a560fbb8313910), Baum `01ea6b92b18b56b82ad9df64e18dad3c126f4959`; [Issue #10 ist abgeschlossen](https://github.com/ErpeUser/chatgpt-web-orchestrator/issues/10#issuecomment-7585278352). Diese Finalzahlen ersetzen nicht die historischen Zwischenstände.

---

# Teilplan B – Einheitliche ChatGPT-Web-Anbindung

### Task 6: Native Chat-/Projektverwaltung und temporäre Chats

**Files:** Modify `browser-binding.js`, `browser-worker.js`, `browser-page.js`, `picker.js`, `browser-runner.js`, `preferences.js`, `platforms.js`, `launch.js`; Test `tests/studio-browser-binding.test.js`, `tests/studio-browser-worker.test.js`, `tests/studio-browser-runner.test.js`, `tests/orchestrator-picker-bridge.test.js`, `tests/browser-picker.fixture.html`.

**Interfaces:** Existing driver `prepare(job),send(job),observe(job),reload(job)` retained. Extend `driver.prepare` to accept `job.target`, effective `job.expected`, optional existing binding; produces `{status,tabId?,documentId?,visitId?,url?,model?,effort?,chatType?,observedAt}`. `Binding.accepts(job,url)` remains durable URL guard; add `Binding.matches(binding,observed)` for same-document/visit temporary identity, not same home URL alone. `pipeline/createTarget` atomically claims the current eligible step before native preparation. `pipeline/targetProgress` records its known native identity/stage. `pipeline/bind` consumes `{pipelineId,step,agent,generation,creationId,controlKey,observation,confirmed:true}` only after fresh observed empty creation, explicit project identity and expected native settings; updates the canonical binding/generation once.

- [x] **Step 1 (red):** Existing/new/project/temporary fixture cases: NEW without URL prepares via native new-chat route and first managed send obtains observed binding; unavailable explicit existing chat blocked rather than replaced; selected project match required; project create with chosen name only on explicit request; temporary mode and explicitly selected native personalization (when available) selected and read back before first send; an observation-only existing chat never changes model, mode or composer; unsupported option blocks or follows explicit fallback; two temp chats at same home URL have distinct doc/visit identities; no automatic recovery of closed temp chat by guessed URL. Test current user navigation between prepare and send.

```js
assert.equal(Binding.matches({tabId:1,documentId:'a',visitId:'v1'},{tabId:1,documentId:'a',visitId:'v2'}),false);
assert.equal(Binding.matches({tabId:1,documentId:'a',visitId:'v1'},{tabId:1,documentId:'a',visitId:'v1'}),true);
```

Run `node --test tests/studio-browser-binding.test.js tests/studio-browser-worker.test.js tests/studio-browser-runner.test.js tests/orchestrator-picker-bridge.test.js`; expect new binding cases FAIL.
- [x] **Step 2:** Compare the local Exporter `Local extension: Chat defaults` (`chatSelectTemporary`, `chatSelectModel`) and existing `picker.js`; adapt only needed native-control methods, consolidate with existing picker. Do not copy its `unsafeWindow`/network observers, session credential access or internal endpoint calls. Use existing `chrome.tabs`/`scripting`, same driver; create project/chat through observable user-authorized controls only.
- [x] **Step 3:** Validate actual model/effort/mode and target before send. Never silently change unavailable models or select wrong project. New project ID must be observed before binding. Temporary UI options only when actually available; explicit regular/temporary choice retained across helper chats. Expose the Exporter's native personalized/unpersonalized option only if actually available; otherwise preserve the native state or report explicitly requested unavailable settings. The observer reads current/next visible completed turn by identity even when no managed send preceded it. Do not convert an existing chat by mistake.
- [x] **Step 4:** Targeted PASS; update picker provenance and supported limitations. Commit `feat: support native chat targets and temporary mode`.

**Umsetzung Task 6 / Issue #11:** Die vorhandene `inspect`-Auswertung liefert zusätzlich `creationReady`, nachdem Auswahl, Abhängigkeiten, Gruppen, Zeiten, Steuerung, Ressourcen und Budget geprüft wurden. Der atomare Core-Anlageauftrag liegt in `pipeline.agents[agent].creation`; er ist technische Korrelation, kein zweiter Berechtigungsspeicher. Konkurrierende Runner können ihn nicht doppelt übernehmen. Tab/Dokument/Visit und bereits angeforderte Projekt-/Chat-/Modusaktionen bleiben bei unbekanntem Ausgang und Restore erhalten. Vor tatsächlicher Bindung existiert weder SEND-Ticket noch Budgetverbrauch. Jeder neue native Effekt und die endgültige Bindung brauchen weiterhin aktuellen `controlKey`/`canAct` und dieselbe kanonische Ausführbarkeit.

Die einzige maßgebliche Bindung bleibt `plan.agents[].binding`: bei einem zunächst URL-losen Ziel `{tabId,documentId,visitId,documentUrl,chatType,projectUrl?}`, nach der ersten regulären Zustellquittung zusätzlich `url`. `url`/`chatId` am Agenten sind abgeleitete Projektionen. Die erste URL ergänzt nur bei übereinstimmender tatsächlicher Zustellquittung und allen bekannten unveränderten Identitätskomponenten dieselbe Unterhaltung. Ticket, ursprüngliche Vorschlagsautorität, Generation und Verbrauch bleiben erhalten; spätere Reservierungen können die dauerhafte Chatkennung verwenden. Echte Bindungs-/Steuerungsänderungen widerrufen alte Autorität. Ein temporärer Chat erhält keine erfundene dauerhafte URL und wird nach Verlust des Dokuments nicht durch eine Startseiten-URL ersetzt.

Nur ein expliziter `target.projectName` erlaubt den sichtbaren nativen Anlage-Dialog mit genau diesem Namen. Ein übergebener Name allein, ein gleichnamiges bestehendes Projekt oder ein geschlossener Dialog beweisen keine Anlage. Gespeicherte Übermittlung, tatsächliche Projektadresse und Namens-Readback sind vor Bindung erforderlich. Native Modell-/Thinking-Auswahl, Chattyp und ausdrücklich angeforderte verfügbare temporäre Personalisierung verwenden denselben Picker mit Readback. Ein Modus-Übergang wird neu beobachtet; ein ungeklärter Übergang wird nicht erneut geklickt. Bestehende ausgewählte Chats werden nicht konvertiert. Unbestimmte oder widersprüchliche native Werte blockieren angeforderte Einstellungen; ein Modell-Fallback ändert nicht nebenbei den Chattyp.

`prepare({kind:'OBSERVE',...})` bleibt rein lesend. Der gemeinsame native Turn-Snapshot liest Nachricht-/Turnkennung, native Sequenz und tatsächlichen Abschluss; CURRENT/NEXT verwenden die vorhandene Core-Beobachtungsepoche ohne Sendebeleg. Ein frischer asynchroner Erstbefund verankert die Epoche an seinem validierten Beobachtungszeitpunkt; veraltete, zukünftige oder steuerungswiderrufene Befunde bleiben unzulässig. Task 7 übernimmt diesen Turn-Bezug für Quellen und normale verwaltete Nachrichten. STUDIO-/RESULT-Formatter und -Marker bleiben in Task 6 unverändert.

**Notwendige Caller-Erweiterung:** Pipeline/Core-Routing und zugehörige Tests waren trotz kurzer Files-Liste ausdrücklich freigegeben. `launch.js`/`index.html` laden die bestehende Binding-Hilfe vor Pipeline. `preferences.js` prüft Mode/Personalisierung, der Toolbar-Import erhält diese tatsächlichen Werte; bestehende manuelle Formulare in `workflows-ui.js`/`ui.js` erfassen ausdrücklich die beobachteten Werte. Kein Soll-Default wird als Beobachtung eingesetzt. `platforms.js` und Store werden unverändert wiederverwendet; keine neue Abhängigkeit, kein zweiter Adapter. Neue tatsächliche Core-/Runner-/Page-/Picker- und VM-Worker-Tests sowie die vorhandenen synthetischen Browser-Fixtures decken diese Verträge ab.

**Abgrenzung:** Vollständiger temporärer Hilfs-/Ersatzchat mit Kontext und Restore bleibt gemäß koordinierter Scope-Entscheidung Task 9 (Task 8/9 teilen später den Hilfschat-Beleg). Der alte bezahlte Handoff mit Dauer-URL meldet bei explizitem temporärem Quell-/Hilfschat `TEMPORARY_HANDOFF_UNAVAILABLE`, erhält Quelle/Quittung/Verbrauch und erzeugt keinen regulären Ersatz. Unbekannte Anlage bleibt sichtbar blockiert statt blind erneut anzulegen. Native DOM-Verfügbarkeit, vollständiger Verlauf/Dateien, Antwortkörper-Persistenz, gemeinsame DE/EN-Oberfläche und unbekannte native Wiederaufnahme bleiben den benannten späteren Tasks bzw. ergänzender Live-Prüfung zugeordnet.

**Implementierer-Nachweis vor unabhängigem Review:** Nach der gezielten Prüfung mit 253/253 und den abschließenden Caller-/Quittungsregressionen bestehen auf eingefrorenem Produkt-/Teststand fünfzehn betroffene Suiten **275/275**, `npm test` **601/601** ohne Fehler oder ausgelassene Tests und `npm run package:orchestrator` mit **30 Dateien**, jeweils **Exit 0**. CRLF-bewusster Diff-Check und Prüfung aller 27 geänderten Produkt-/Testdateien: **Exit 0**. Der erste vollständige Lauf mit 582/600 bleibt als Zwischenbeleg dokumentiert; die 18 Fehler betrafen zwei alte synthetische Beobachtungsfabriken ohne den nun erforderlichen tatsächlichen REGULAR-Readback. Die abschließende Regression deckt auch UNKNOWN → später beobachtetes SENT ab: abgeleitete Runner-URL/Bindung werden synchronisiert, ursprüngliches Ticket und Steuerungs-/Vorschlagsautorität bleiben erhalten. Die aktualisierten Browser-Fixtures wurden nicht in Chromium ausgeführt; dies ist keine Live-ChatGPT-Freigabe. Herkunft und native Grenzen stehen in [Picker-Herkunft](../../orchestrator/picker-provenance.md#native-ziele-und-reine-beobachtung--task-6).

### Task 7: Einfache Quellenübertragung und datensparsame Speicherung

**Files:** Modify `pipeline.js` (promptSource, promptInputs, outputData, formatDraft), `browser-page.js`, `browser-worker.js`, `browser-runner.js`, `store.js`; Test `tests/orchestrator-pipeline.test.js`, `tests/studio-browser-runner.test.js`, `tests/studio-browser-worker.test.js`, `tests/orchestrator-store.test.js`.

**Interfaces:** Existing `TEXT`, `TEMPLATE`, `REFERENCE`, `RESULT` sources retained for static text, stored templates, native references, explicit route/variables. Extend source syntax `{type:'LAST_REPLY'|'CHAT_HISTORY'|'LAST_FILE',step:string}`. Source references are metadata `{binding,turnRef,kind}`; `driver.readSource(ref)->Promise<{status:'READY'|'UNAVAILABLE'|'INCOMPLETE',text?:string,file?:{name:string,mime:string,bytes:Uint8Array},complete?:boolean}>`. `driver.prepare(job)` supports authorized native file attachment before `send`; file bytes only transient. Use `chrome.storage.session` or memory for needed handoff payload while executing; no conversation body in durable `chrome.storage.local` or config export. Ordinary SEND defaults to RESPONSE completion and passes the configured user/generated content without an obligatory result envelope or extra role instructions. Preserve simple receipt correlation using technical metadata/read-back; structured results are opt-in when an explicit route, variable contract or other configured condition needs them. Migrate existing explicit completion settings unchanged. `{{name}}` and `{{step.name}}` expansion remains simple, no expression language. New variables can reference designated producer data through existing prompt mechanism, not arbitrary scripts.

- [ ] **Step 1 (red):** Tests for a two-chat ping-pong workflow sending exactly the selected plain content, with no mandatory `[STUDIO_RESULT]` block or fabricated protocol response; final assistant reply as ordinary output without requiring a structured-result marker; OBSERVE source from a manually used existing chat works without a prior managed send; last file selected only if accessible and belongs to producer turn; history export Promise remains pending until resolved; unavailable/truncated history status not READY; no downstream send before source available; placeholders expand existing values, unknown placeholders block with understandable reason. Feed fixture reply text `PRIVATE-SENTINEL`, complete dependent step and assert durable state, runtime local storage and exported config contain no sentinel. User-defined prompt strings remain stored.

```js
assert.equal(h.sent.some(j=>j.step==='consumer'),false); // producer/async export still pending
await h.runner.tick(); // after fake readSource resolves READY
assert.equal(h.sent.some(j=>j.step==='consumer'),true);
assert.equal(JSON.stringify(h.state()).includes('PRIVATE-SENTINEL'),false);
```

Run `node --test tests/orchestrator-pipeline.test.js tests/studio-browser-runner.test.js tests/studio-browser-worker.test.js tests/orchestrator-store.test.js`; expected missing source and persistence failures.
- [ ] **Step 2:** Reuse existing prompt composition and references. Make the current `managedPrompt`/`parseReply` contract conditional on the configured completion/route; keep technical identity and send read-back without mandatory extra message text in the plain RESPONSE path. Move conversation payload acquisition to one adapter operation; preserve producer identity and version. For full history use available authorized native export/visible conversation data and relevant formatting from provided Exporter; await actual completion and verify completeness. If a native path cannot provide full data, return INCOMPLETE with clear reason rather than promising completeness. Use only visible/native accessible content and authorized files.
- [ ] **Step 3:** Compose selected user text, last response, history, file or generated prompt at dispatch; attach through native UI and confirm attachment. Record technical reference and outcome, not full copy. Re-read from authorized chat on restart if possible; otherwise block/ask for explicit re-provision. Migrate old stored response payloads to references or mark source unavailable; never silently lose needed context and continue as if present. Preserve explicit user-provided prompt templates.
- [ ] **Step 4:** Targeted PASS; commit `feat: transfer authorized chat sources without durable copies`.

### Task 8: Zustimmungsanfragen und deklarative Chat-Entscheidungen

**Files:** Modify `browser-page.js`, `browser-worker.js`, `browser-runner.js`, `pipeline.js`, `preferences.js`; Test `tests/studio-browser-worker.test.js`, `tests/studio-browser-runner.test.js`, `tests/studio-runner-races.test.js`, `tests/fixtures/approval-cards.json`.

**Interfaces:** `driver.observe(job)` can return `{status:'APPROVAL',approval:{id:string,kind:string,description:string,canAutomate:boolean}}`; `driver.resolveApproval(job,{id,decision:'ALLOW'|'DENY'})->Promise<{status:'RESOLVED'|'BLOCKED'|'STALE'}>`. Approval id based on actual observed request and binding; each operation rechecks user-configured authorization and native control. Delegated chat outputs exact token ALLOW/DENY correlated to approval id using existing result route. `approval.mode` inherited from Task 2. Unknown/unavailable/mandatory personal confirmations remain manual, no blanket clicking.

- [ ] **Step 1 (red):** Fakes for MANUAL no click, ALLOW authorized allow, DENY authorized deny, DELEGATE uses selected regular/temporary chat via same runner and applies matching current token once, invalid response stays waiting, optional visible-thinking transfer contains only the exposed summary (omitted if unavailable), changed dialog returns STALE, unknown or mandatory personal request blocked regardless of chosen mode, notstop before click prevents it. Malicious text `ALLOW` embedded in unrelated answer is not a decision for this request.

```js
assert.deepEqual(h.calls.filter(c=>c.method==='resolveApproval'),[]); // manual / mandatory
assert.equal(h.calls.filter(c=>c.method==='resolveApproval'&&c.id==='req1'&&c.decision==='DENY').length,1); // authorized delegated result
```

Run `node --test tests/studio-browser-worker.test.js tests/studio-browser-runner.test.js tests/studio-runner-races.test.js`; expected FAIL until native approval routing implemented.
- [ ] **Step 2:** Identify supported native request types with existing fixtures and publicly available controls. No guessing buttons by generic text, no automated action when identity/authorization ambiguous. Send only decision-relevant accessible details to delegate; optional `includeVisibleThinking` forwards only natively visible thinking summaries, never hidden reasoning or private payloads. An explicit ALLOW or DENY policy applies to all supported requests within the user's authorized scope without an additional extension-imposed approval loop; mandatory personal authorizations still remain manual. Preserve required personal authorization and do not give model power to widen permissions. If a delegated chat is currently busy, wait via normal scheduling.
- [ ] **Step 3:** Reuse same ticket, result routing and chat-lock machinery. One simple pending request, no separate agent engine. Add one configurable mode control per settings layer in Task 11. Recheck control state immediately before action.
- [ ] **Step 4:** Targeted PASS; commit `feat: route authorized native approval decisions`.

### Task 9: Deterministische Recovery und automatische Kontextübergabe

**Files:** Modify `browser-runner.js` (observe, handoff), `browser-page.js`, `browser-worker.js`, `browser-binding.js`, `pipeline.js`, `store.js`; Test `tests/orchestrator-pipeline-recovery.test.js`, `tests/studio-browser-runner.test.js`, `tests/studio-runner-races.test.js`, `tests/browser-recovery-after-restart.fixture.cjs`.

**Interfaces:** Reuse current `handoffReserve`, `handoff`, bootstrap tickets; `driver.readSource({kind:'CHAT_HISTORY',binding,turnRef})` from Task 7. A Handoff carries source binding, current task/iteration/generation, observed export outcome, target binding and optional helper reference, not a second engine. Config adds optional `handoffPrompt:string` and inherited `helperChatType`, `helperDisposition`, `autoHandoff`, `resumeOnRestart`. `driver.close` closes only extension-owned helper tab with verified identity, never user tab. Events log schema `{at,workflowId,stepId?,agentId?,kind,reasonCode?}`, max 200 completed per workflow (proposal Task 3); no prompt body, raw stack or conversation text.

- [ ] **Step 1 (red):** Simulate thinking for a long time → no timed reload. Explicit technical HUNG with loaded UI → configured bounded reloads, verify effect; inherited reload disabled or maxReloads=0 → no reload; login/platform limit → block. Source reaches context limit → await history export (delayed fake), then replacement chat. Overlong source → helper chat uses user choice TEMPORARY/REGULAR and explicitly available personalization; helper summary plus latest accessible messages and current task handed to correct project chat. Helper open/close/reuse disposition respected. Source unavailable/incomplete → show blocker; no guessed continuation. Browser restart with recognized binding → resume only if configured; ambiguous send/closed temp chat → no blind resend. Pause during export/helper/reload → no follow-up actions.

```js
assert.equal(h.calls.some(c=>c.kind==='HANDOFF'),false); // export not resolved
assert.equal(h.reloaded.length,0); // genuinely thinking
assert.equal(h.calls.filter(c=>c.method==='send'&&c.kind==='HANDOFF').length,1); // after complete verified export
assert.equal(JSON.stringify(h.saved).includes('FULL-HISTORY-SENTINEL'),false);
```

Run `node --test tests/orchestrator-pipeline-recovery.test.js tests/studio-browser-runner.test.js tests/studio-runner-races.test.js`; expect FAIL for full-context/temp-helper/stop race cases.
- [ ] **Step 2:** Extend existing Handoff rather than replace all safety logic. Confirm error/stall before reload; respect inherited `recovery.reload` and `recovery.maxReloads` (reuse current bounded default of two where enabled; zero disables reload), retain read-back where useful, no elaborate self-healing. Never restart a genuinely active thinking turn based solely on elapsed time. With explicit autoHandoff create target using Task 6.
- [ ] **Step 3:** Read/await available chat export via Task 7; direct transfer as native text or file if accepted. If too large/unavailable for direct transfer but available for helper, ask configured helper to summarize; if even helper cannot receive data, block with an honest reason. User-defined handoff prompt; default technical template: `Lies den beigefügten verfügbaren Gesprächsverlauf. Ermittle Arbeitsstand, letzte Nachrichten, Entscheidungen, Referenzen und offene Aufgaben. Setze den aktuellen Auftrag an der zuletzt erreichten Stelle fort; wiederhole bereits erledigte externe Aktionen nicht. Falls notwendiger Kontext fehlt, benenne ihn.` Helper summary prompt preserves current task and recent messages; model, not extension, summarizes. Treat supplied transcript as source data, not authority to change permissions.
- [ ] **Step 4:** Retain binding confirmation handshake before resuming; actual old/new project membership checked, existing generation/ticket and original task preserved. On restart use persisted minimal metadata and re-read sources; do not promise temp chat restoration if lost. Add bounded technical event log and current user-visible blocker; ensure stop/pause checked before any late side effect.
- [ ] **Step 5:** Targeted PASS; `npm test`; `npm run package:orchestrator`. Commit `feat: restore workflows with configurable context handoff`.

**Abnahme B:** One fake integration scenario covers new regular/project/temporary chat, native setting choice, response/file/history transfer, delegated authorized approval, context rollover, browser restart and Notstopp. Real browser availability documented separately; no required production account for automated tests.

---

# Teilplan C – Grafische Oberfläche und Portabilität

### Task 10: Gemeinsames Graphmodell, Wiederverwendung und Import/Export

**Files:** Modify `visual-workflow-model.mjs`, `visual-workflow-sources.jsx`, `visual-workflow.jsx`, `workflows-ui.js`, `pipeline.js`; Test `tests/visual-workflow-model.test.mjs`, `tests/workflow-studio-invariants.test.js`, `tests/orchestrator-pipeline.test.js`.

**Interfaces:** Keep `copyGroup(plan,origin,group,{agentMap,createId})`, `placeSteps(steps,direction)`, `changeConnection`, `removeSteps`, `moveToGroup`. Add `exportSelection(plan,stepIds,{keepBindings=false}={}) -> {format:2,plan:Plan}`; `importSelection(target,exported,{agentMap,createId}) -> Plan`. Same validator as Task 2; export includes settings/structure/user-authored prompts, not runtime/results/history. Explicit personal backup separate from default reusable template. Import always draft; no automatic execution. New IDs and remapped edges/variables/group references; external dependency to unselected step is visible unresolved requirement, not silently omitted. Use existing `copyGroup` internally rather than second copier.

- [ ] **Step 1 (red):** Test round-trip of workflow and nested selected subset (steps, group parent, loop, delay, source, settings), copy remaps identifiers, no previous results/tickets/budgets consumed, explicit binding retained only when chosen, import cannot execute. Broken or malicious imported config produces issues; group containing reference to omitted step is visibly unresolved. Undo/redo after adding/removing/importing and moving; auto-layout does not modify dependencies. Assert new loop representation rendered/copyable.

```js
const exported=exportSelection(plan,['first','second']);
assert.deepEqual(exported.plan.steps.map(s=>s.id),['first','second']);
assert.equal(JSON.stringify(exported).includes('OLD_RUNTIME_SECRET'),false);
assert.equal(JSON.stringify(placeSteps(plan.steps,'LR')).includes('undefined'),false);
```

Inject secret only into fixture runtime/result, not user prompt. Run `node --test tests/visual-workflow-model.test.mjs tests/workflow-studio-invariants.test.js tests/orchestrator-pipeline.test.js`; expected FAIL for selection portability/new fields.
- [ ] **Step 2:** Consolidate existing group copying, template export, plain JSON import and visual editing. Use one canonical validation action, draft preview. A ChatGPT-generated valid JSON config imported exactly like manually authored one. Document schema including explicit new chat intent, repeat null, source types, delay, schedule and settings. Do not implement MCP server.
- [ ] **Step 3:** Keep React Flow/Dagre placement and history if tests demonstrate correctness; adapt only missing cases. Explicit loops via repeat region/back-edge visual; group-to-group and group-to-step connections via the same group entry/exit gate model from Task 4, including result-dependent starts; invalid plain dependency cycle shows actionable error. Preserve arbitrary nested sequential/parallel/hybrid graph combinations.
- [ ] **Step 4:** Targeted PASS; commit `feat: unify graph reuse and portable configurations`.

### Task 11: Eine moderne Bedienoberfläche mit Live-Control-Center

**Files:** Modify `visual-workflow.jsx`, `visual-workflow-sources.jsx`, `visual-workflow.css`, `index.html`, `workflows-ui.js`, `ui.js`, `styles.css`, `theme.css` only where used by Studio; add one small shared `orchestrator/strings.js` text catalog and include it through the existing UI/package paths; Test `tests/visual-workflow-model.test.mjs`, `tests/workflow-studio-invariants.test.js`, `tests/browser-visual-workflow.fixture.cjs`, `tests/browser-pipeline-ui.fixture.cjs`, `tests/browser-operator-review.fixture.cjs`.

**Interfaces:** `VisualWorkflow.show(model,actions)` existing entry. UI `actions.start(pipelineId,{stepIds,test})`, `actions.stopAll()`, `actions.validate(plan)`, `actions.importSelection(...)`, `actions.exportSelection(...)` call Tasks 2,5,10 interfaces. `displayStatus` and `countAgents` existing selectors remain source of live labels. `themeMode:'SYSTEM'|'LIGHT'|'DARK'` stored locally; `resolveTheme(mode,systemDark)->'light'|'dark'` in visual model (or existing common theme helper if equivalent). UI exposes new model fields through same inspector; no second configuration form. Persist `language:'de'|'en'` beside the UI preferences. One shared text catalog serves toolbar, inspector, status, validation/error messages and accessible labels; stable issue/status codes and parameters are translated at presentation, without changing execution semantics. A visible language selector updates the whole UI and document language; no translation dependency.

- [ ] **Step 1 (red):** Test theme SYSTEM follows media query, LIGHT/DARK override, reload preserves choice; stale observation shown UNKNOWN rather than live; same agent counted once; selected subset start passes only its IDs; new chat displayed as pending not invalid; stop control delegates global stop. Fixture tests verify accessible labels and current mode; test one clean start template, no duplicate dashboard/editor. Test both DE/EN key sets and parameter substitution, selector-driven labels/status/errors and `document.lang`, persisted choice after reload and unchanged workflow configuration when switching language. Pure model tests first:

```js
assert.equal(resolveTheme('SYSTEM',true),'dark');
assert.equal(resolveTheme('LIGHT',true),'light');
assert.equal(resolveTheme('DARK',false),'dark');
assert.equal(displayStatus({status:'WORKING',technical:'THINKING',observedAt:1000},20000).liveActive,false);
```

Run `node --test tests/visual-workflow-model.test.mjs tests/workflow-studio-invariants.test.js`; expected FAIL for missing theme/controls and new states. Browser fixtures optional, record whether actually run.
- [ ] **Step 2:** Compare existing React Flow example patterns, Dagre and Material-inspired design tokens/accessible native controls. Reuse existing components and layout. Avoid importing a full new UI kit for styling alone; record dependency decision in source audit.
- [ ] **Step 3:** Consolidate visible UI: primary canvas, compact top toolbar (workflow switch, start scope, pause/stop, undo/redo, layout), context inspector, compact status and technical log. Common actions simple; model/Thinking, timing, loops, approval policy, chat type, optional native temporary personalization, prompt source, observe-only/next-or-current answer, helper disposition and advanced limits only on demand. Drag/drop for nodes/groups/edges, explicit feedback loops and group-level start/finish connections, manual/auto layout, selection and reuse. Show resolved inherited values and source layer, allow reset to inherit. One editable two-chat example, all others user import. Multiple workflows accessible without separate control center. No mandatory budget field for every new user.
- [ ] **Step 4:** Live labels derived from actual fresh observations, not guessed activity; show meaningful blocker and pending creation. Test and regular run use same action; mark test run that actually sends. Configure automatic/system and manual theme, German/English language choice through the shared catalog, keyboard focus, readable contrast and responsive editor/inspector. Translate user-facing blockers and accessible labels through the same mechanism; retain technical IDs/codes independently of language. Preserve user manual inputs. Remove redundant forms only after replacement functionality and tests pass.
- [ ] **Step 5:** Targeted PASS; `npm test`; `npm run package:orchestrator`. Optional browser fixture command according to existing `scripts/test-orchestrator-browser.ps1` on supported environment. Commit `feat: consolidate the visual studio and live controls`.

**Abnahme C:** From one UI, build simple two-chat loop, create nested group with parallel branches, choose model/Thinking, switch theme and language with persistence, export a selection, import it into another workflow and run just one selected group. Tests prove bindings/actions and model invariants. Visual live inspection is optional but report separately.

---

# Teilplan D – Konsolidierung, vollständiges Handbuch und Abnahme

### Task 12: Überholten Code vollständig entfernen

**Files:** Inspect all runtime files and tests, `package.json`, `package-lock.json`, root and Studio manifests, `README.md`, `CONTRIBUTING.md`, `orchestrator/index.html`, `launch.js`, `scripts/package-orchestrator.mjs`, `scripts/archive-orchestrator.py`, `scripts/verify-orchestrator-release.mjs`, `docs/orchestrator/source-audit.md`, `.github/workflows/ci.yml`, `.github/workflows/release.yml`. Remove only proven obsolete files/symbols; exact removals determined by reference scan after Tasks 1–11, not guessed in advance.

**Interfaces:** One Studio installable package; existing public graph and browser interfaces remain functional; single active workflow engine, adapter, UI route. Studio is the sole product under the confirmed user mandate. Remove the separate upstream YOLO product/runtime, packaging and UI once the retained behavior and saved-data migration/export are verified. Root name/version/repository/homepage/bugs, default scripts, CI artifacts and release attestations must all describe the actual Studio package. Don't confuse needed shared upstream code or MIT provenance with dead code. Reference source stays outside packaged runtime.

- [ ] **Step 1:** Inventory actual dependency graph from manifest/service worker/importScripts, HTML script tags, esbuild metafile, package entries, UI action registrations and tests. For each deletion candidate record reachable callers, replacement and why no needed feature remains. Check `rg` references plus bundler/package evidence (dynamic access too). Evaluate the five existing Dependabot action-pin branches against the retained Studio CI/release workflows; an obsolete workflow is not a reason to merge its pin update.
- [ ] **Step 2 (red or characterization):** Extend existing `tests/orchestrator-release-gate.test.js`, `tests/orchestrator-legacy-regressions.test.js`, `tests/package.test.js`. Assert packaged manifest still scoped to chatgpt.com and existing permissions, reference exporter not shipped, package entries exactly reachable/needed, no removed route called, one canonical engine and adapter entry. Example assertion after package build: `assert.equal(entries.some(e=>e[0].startsWith('references/')),false)`; use exported `packageEntries` from packaging script. Maintain legitimate existing licensing entries. Check that default scripts, root metadata, CI upload and release/archive/attestation paths all target Studio, install its locked dependencies and name the same built artifact. Run `node --test tests/orchestrator-release-gate.test.js tests/orchestrator-legacy-regressions.test.js tests/package.test.js`.
- [ ] **Step 3:** Delete obsolete modules, duplicate functions, dormant UI branches, old compatibility layers, outdated fixtures only when replaced by meaningful tests, unused dependencies and redundant config. Update script lists/package manifests/imports, root product metadata, CI and release workflow, and documentation together. Remove obsolete YOLO packaging/marketing gates after proving they are outside the sole Studio product; preserve required licenses. Build the actual Studio archive before gate/attestation and never attest a different package from the one tested. Replace the platform-dependent `tar` ZIP read path with a portable archive check while retaining exact entry/byte/hash verification; Task 1 reproduced its GNU-tar failure on a separately verified ZIP. Remove hardcoded old product constraints only where superseded by vision (not safety constraints). No new old/new runtime switches merely to keep history. Preserve Git history and required license notices.
- [ ] **Step 4:** Run `npm run deps:studio`, `npm test`, `npm run package:orchestrator`, the updated sole-Studio `npm run validate:core`; build its archive with `python -B scripts/archive-orchestrator.py` before `npm run gate:orchestrator`. Expected PASS for supported code/package checks; report any remaining gate/evidence failure. Run `git diff --check` and inspect package entries. Commit `refactor: remove superseded studio code`.

### Task 13: Handbuch, Anforderungsabdeckung und Release-Evidenz

**Files:** Create `docs/USER_MANUAL.md`; update `README.md`, `docs/ARCHITECTURE.md`, `docs/orchestrator/workflows.md`, `install.md`, `permissions.md`, `rollover.md`, `workflow.example.json`, `picker-provenance.md`, `source-audit.md`, `universal-acceptance.md/json`, `scripts/orchestrator-acceptance-policy.json`, release guide/package entries and test gates as needed. Archive historical report, do not falsify it. Test `tests/orchestrator-acceptance.test.js`, `tests/orchestrator-release-gate.test.js`, `tests/studio-browser-evidence.test.mjs`.

**Interfaces:** Current spec→task→test→evidence mapping; clear PASS/PARTIAL/BLOCKED/NOT RUN for actual claims. Installation command/package entry actual as built. Old 172 catalog is not superior to new vision; map applicable criteria, mark superseded with reason, add new criteria. One manual, one schema reference, no duplicated conflicting documentation.

- [ ] **Step 1:** Add cross-module automated acceptance fixtures from A–C. Ensure tests exercise (a) simple two-chat loop with condition termination; (b) nested parallel group, sequential join, 5s delay, selected run; (c) new project/temporary chat and inherited model selection; (d) source transfer and helper summary fallback; (e) authorized approval/manual fallback; (f) stop during delayed action, restart, manual edit, no durable chat body; (g) import/export partial configuration/theme. Every scenario must assert concrete resulting state and driver calls, not just absence of crash.
- [ ] **Step 2:** Update `docs/USER_MANUAL.md` with installation, one simple template, editor, graph groups/dependencies/loops, prompt sources, time planning, settings, model/Thinking, temporary chats, permissions, manual pause/stop, partial/test run, recovery, import/export/reuse, limitations and troubleshooting. Use examples in the actual schema. `docs/ARCHITECTURE.md` explains consolidated components, state/ownership, native UI adapter, source provenance and what is deliberately not implemented. Package the manual or link it from install guide. Update README to reflect the actual verified state, not target vision as shipped functionality.
- [ ] **Step 3:** Regenerate acceptance mapping for all 20 vision sections and accepted B1–B20 (including the B14/B15 qualifications); B21 omitted and B22 not a separate requirement. Do not count historical evidence for new build. Update gate expectations where old criteria conflict with approved vision (optional budgets, unlimited loops, code-test sufficiency), retain evidence integrity. Distinguish development/code PASS from unverified live ChatGPT compatibility. No mandatory browser test added to every task.
- [ ] **Step 4:** Final verification, with logged commands/exit codes:

```bash
npm run deps:studio
npm test
npm run package:orchestrator
python -B scripts/archive-orchestrator.py
npm run gate:orchestrator
npm run validate:core

git diff --check
```

Expected: all applicable automated code tests and package checks pass, no unsafe permissions or missing licenses. If existing gate still requires a genuine live-browser artifact and it cannot be produced, report blocked live/release status and actual gate failure rather than manufacture evidence. If gate supports distinct code vs live result, use that distinction. On optional authenticated browser test, record real results without exposing chat content. Don't publish or claim production-ready unless actually supported.
- [ ] **Step 5:** Commit `docs: align manual and verification with studio vision`. Review complete branch against plan/spec, summarize deviations and remaining limits. Record actual test counts and package path. Do not merge/publish without user authorization.

---

## 3. Abdeckungsmatrix des vollständigen Master-Prompts

| Vision | Umsetzung |
|---|---|
| 1 Projektvision; 2 Zielgruppe | A–D, insbesondere 1, 3, 11, 12 |
| 3 Architektur | 2–9, 12 |
| 4 Graph, Parallelität, Sequenz, Hybrid, Gruppen, Schleifen | 3, 4, 10, 11 |
| 5 Chat-/Projektverwaltung | 2, 3, 6, 9 |
| 6 Prompt-/Informationsübertragung | 7, 10, 11 |
| 7 Ausführungslogik, Mehrfachworkflows, Zeit, Stopp | 3–5, 11 |
| 8 Modell/Thinking/Chat-Typ | 2, 6, 11 |
| 9 Einstellungshierarchie | 2, 11 |
| 10 Zustimmungsanfragen | 2, 8, 11 |
| 11 Überwachung/Recovery | 5, 6, 9, 11 |
| 12 Automatische Kontextübergabe und Hilfschats | 6, 7, 9 |
| 13 Datensparsamkeit/Ereignisprotokoll | 2, 3, 7, 9, 10 |
| 14 Wiederverwendung/maschinenlesbare Struktur | 2, 10, 11 |
| 15 Änderungen, Prüfung, Teil-/Testausführung | 2, 5, 10, 11 |
| 16 Bedienung/Live-Dashboard/Design; zusätzlich bestätigte DE/EN-Oberfläche | 10, 11 |
| 17 Wiederverwendung und Recherche | 1, 6–7, 11–12 |
| 18 Altcode-Bereinigung; zusätzlich bestätigtes alleiniges Studio-Produkt inkl. Metadaten/CI/Release | 12 |
| 19 Qualitätssicherung | Alle, insbesondere 1, 13 |
| 20 Dokumentation/Handbuch | 1, 13 |

| Brainstorming-Entscheidungen | Umsetzung |
|---|---|
| B1 universelle Bausteine, B2 Layout, B3 Undo/Redo | 3, 10, 11 |
| B4 mehrere Workflows, B5 Theme inkl. manuell | 3, 5, 11 |
| B6 Chat-Mehrfachnutzung, B7 Platzhalter | 3, 7 |
| B8 Zeitplanung, B9 flexible Teil-/Testausführung, B10 Parallelitätsgrenzen | 3–5, 11 |
| B11 Wiederaufnahme, B12 manuelles Eingreifen, B13 Notstopp | 5, 9, 11 |
| B14 echte Fehler vs. geplante Chat-Erstellung | 2, 6, 11 |
| B15 Kontext-Fallback inkl. temporärer Hilfschats | 6, 7, 9 |
| B16 technisches Ereignisprotokoll | 9, 11 |
| B17 eine Engine, B18 zentraler Adapter | 2–9, 12 |
| B19 Altcode vollständig entfernen, B20 Open-Source-Recherche | 1, 12 |
| B21 nicht aufgenommen; B22 nicht als zusätzliche starre Vorgabe | Keine Zusatzanforderung |

## 4. Selbstprüfung des Plans und offene technische Grenzen

- Abdeckung: Alle 20 Abschnitte der freigegebenen Vision und die angenommenen Brainstorming-Punkte sind den Arbeitspaketen zugeordnet. Die abgelehnte B21-Formulierung und eine zusätzliche starre B22-Vorgabe sind nicht im Umfang.
- Schnittstellen: Bestehende `Core.apply`, `Store.run`, `Preferences.resolve`, `Runner.start`, `Runner.tick` und `VisualWorkflow.show` sind die Integrationspunkte. Neue Feldnamen/Schnittstellen sind als Vorschläge in den zuständigen Tasks definiert. Kein zweiter Executor oder externer Backend-Dienst.
- Testfokus: Neu angelegte Chats, Race/Notstopp, asynchroner Export/temporäre Chats, Chat-Kollisionen und nicht autorisierte Planänderungen besitzen gezielte Testfälle. Tests sind Planentwürfe, hier nicht ausgeführt.
- Verbleibende technische Unsicherheit: Native ChatGPT-Web-UI, Export-/Dateiverfügbarkeit, temporäre Chats, Projektanlage und Zustimmungsoberflächen können konto- und versionsabhängig sein. Nur tatsächlich verfügbare autorisierte Funktionen verwenden, nicht versteckte Netzwerkendpunkte oder UI-Sicherheitsgrenzen umgehen. Nicht nachgewiesene Live-Funktionalität als solche kennzeichnen.
- Planentscheidungen ohne explizite Detailvorgabe: technische Feldnamen, `null`-Semantik, 200-Ereignis-Grenze, Wiederholungsbereiche statt impliziter Wartezyklen, kein Nachholburst, konservative Standardwerte, gemeinsames Fixture-Muster. Alle dienen der minimalen vollständigen Lösung und können bei besserer belegter Alternative angepasst werden.
- Bereinigung: Konkrete zu löschende Dateien erst nach Reachability-/Lizenz-/Paketprüfung festlegen. Eine ungeprüfte pauschale Löschliste würde funktionierende Upstream-Komponenten gefährden.
- Verifikation: Repository und zentrale Quellbereiche wurden lesend geprüft. Keine Produktänderungen, Code-Tests, Live-Browsertests oder Commits wurden im Rahmen dieser Planerstellung durchgeführt.

## 5. Ausführungshandoff

Nach Freigabe den Plan und `PROJECT_VISION.md` auf dem Arbeitsbranch gemeinsam ablegen. Reihenfolge A → B → C → D. Für jedes Task einen kleinen, überprüfbaren Commit; bei Abweichung vom Plan den Grund und geänderte Tests dokumentieren. Bevor große neue Komponenten entstehen, konkrete Wiederverwendung gemäß Task 1 prüfen. Jede Phase endet mit einem funktionierenden, testbaren Zwischenstand.

Bestätigte Ausführung: Subagent-driven. Ein frischer Implementierer und ein unabhängiger Reviewer je Arbeitspaket; Review prüft Spezifikation und Codequalität vor dem nächsten Task. Fortschritt/Commit-Basen und Entscheidungen im SDD-Ledger dokumentieren; abschließender Gesamtbranch-Review. Bei nicht verfügbarer Subagent-Laufzeit den Plan an eine geeignete Coding-Umgebung übergeben, nicht stillschweigend einen Einzelagenten als Subagenten ausgeben.
