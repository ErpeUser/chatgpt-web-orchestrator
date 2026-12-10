# Quellprüfung und Wiederverwendung

## Arbeitsbaseline vom 10.12.2026 — Task 1 / Issue #6

Die freigegebene [Projektvision](../../PROJECT_VISION.md) bestimmt den Soll-Zustand. Der bestehende [13-Task-Plan](../superpowers/plans/2026-12-10-universal-visual-workflow-studio.md) und die [zentrale Abdeckungsmatrix](universal-acceptance.md) verbinden ihn mit dem tatsächlichen Bestand; die weiter unten erhaltenen Berichte sind historische Quellenbefunde.

| Identität | Beobachteter Stand |
|---|---|
| Arbeitsbranch | `feat/universal-visual-workflow-studio` |
| Commit / Tree | `4c41bb5c9be946129a21e1885cb79fd5003109ee` / `bbc1fd7fe38e44d375b3cc5184032d54e37b8004` |
| Arbeitsverzeichnis bei Task-Start | `git status --short`: leer |
| Abweichung zur Planbasis `06d88769` / Tree `c6b67c39` | Nur `AGENTS.md`, `PROJECT_VISION.md`, bestehender Implementierungsplan und zwei Exporter-Referenzdateien hinzugekommen; keine Produktcodeänderung |
| Lokale Werkzeuge | Linux, Node.js `24.22.3`, npm `11.21.3`, Git `2.56.1` |

Die folgenden Befehle wurden am 10.12.2026 auf dieser Baseline ausgeführt. Die Testzahl ist ein aktueller Entwicklungsnachweis für die vorhandene Suite; sie belegt weder vollständige Visionsabdeckung noch Live-Kompatibilität.

| Befehl | Tatsächlicher Befund | Exitcode |
|---|---|---:|
| `npm run deps:studio` | 27 Pakete aus dem Lockfile installiert; keine neue Abhängigkeit hinzugefügt | 0 |
| `npm test` | 428 Tests, 428 bestanden, 0 fehlgeschlagen | 0 |
| `npm run package:orchestrator` | Studio 0.3.1, 30 Dateien in `dist/orchestrator` | 0 |
| `npm run gate:orchestrator` | `dist/chatgpt-web-orchestrator-0.3.1.zip` fehlt; Gate bricht vor der eigentlichen Abnahme ab | 2 |

Der fehlende ZIP-Schritt wurde anschließend mit dem vorhandenen Skript ausgeführt (Windows-Aufruf: `py -3.12 -B scripts/archive-orchestrator.py`):

| Wiederholung mit Archiv nach den Dokumentationsänderungen | Tatsächlicher Befund | Exitcode |
|---|---|---:|
| `npm run package:orchestrator` | 30 Studio-Dateien gebaut | 0 |
| `python -B scripts/archive-orchestrator.py` | ZIP und SHA-256-Nachweis erzeugt, 30 Einträge | 0 |
| `npm run gate:orchestrator` | Das hiesige GNU `tar -tf` kann das ZIP nicht lesen: `This does not look like a tar archive` | 2 |
| Separate lesende ZIP-Prüfung mit Python `zipfile` | Archiv lesbar; alle 30 Einträge entsprechen der deklarierten Paketliste und den Quelldateien bytegenau; Exporter-Referenz nicht enthalten | 0 |

Der zweite Gate-Versuch erreicht wegen des vorhandenen plattformabhängigen ZIP-Lesers ebenfalls keine vollständige Abnahme. Task 12 korrigiert diesen Paket-/Gatepfad; Task 1 ändert keinen Prüfcode. Beide Abbrüche sind weder Browserergebnisse noch eine bestandene Freigabe. Der historische JSON-Katalog bleibt unverändert an sein damaliges Archiv gebunden; Tasks 12/13 aktualisieren aktuelle Katalog-/Archivbindung und Evidenz gemeinsam. Ein lesbares ZIP und passende Quelldateien ersetzen diese Nachweise nicht.

Der gesondert gelesene [GitHub-CI-Lauf 48506420383](https://github.com/ErpeUser/chatgpt-web-orchestrator/actions/runs/48506420383) gehört zu `4c41bb5`: Core-Jobs unter Node 20/24 und das alte YOLO-Paket bestehen; der Marketing-Job scheitert am Prüfsummenabgleich von `docs/assets/yolo-mark.svg` (erwartet `99bcf583d644d60a1792e3a55a9a98f5f7228a3fd9ddbad235000ff9790aae12`, tatsächlich `4ef0e131378076aa5e1e4800e35b2d09f8fc340a1f305c220be7bdcd6ff97f2b`). Das ist kein Studio-Release-Nachweis. Die fünf bestehenden Dependabot-Zweige ändern nur Action-Pins; ihre Relevanz wird in Task 12 gegen die verbleibenden Studio-Workflows geprüft. Die ursprünglichen Windows-Arbeitsstände sind erhalten; ihr Code entspricht nach Zeilenendennormalisierung dem veröffentlichten 0.3.1-Stand. Diese Herkunftsprüfung ersetzt keine neue Windows- oder Browserausführung.

Vier zusätzliche synthetische Runner-Reproduktionen schlagen gegen die unveränderte Baseline erwartungsgemäß fehl: Reload nach Pause (Tasks 5/9), verspäteter Supervisor überschreibt neuere Nutzeränderung (Task 5), bereits reservierter unselektierter Schritt wird beim Teilstart gesendet (Task 5), Antworttext bleibt dauerhaft in Zustand und Backup (Tasks 3/7, Folgepfade 9/10). Die konkreten Ergebnisse und die Zuordnung aller 20 Visionsabschnitte sowie T001–T172 stehen in [universal-acceptance.md](universal-acceptance.md). Task 1 verändert dafür keinen Produktcode.

### Quellenmatrix für die verbleibenden Lücken

Die eigene Baseline wurde mit tatsächlich gelesenen Implementierungen und Lizenzdateien verglichen. Versionsangaben sind geprüfte Stände, keine Aufforderung zum Update. Entscheidungen: **BEHALTEN** = vorhandenen gemeinsamen Pfad weiterentwickeln; **ADAPTIEREN** = nur benannten Teil nach Tests übernehmen; **NICHT ÜBERNEHMEN** = keine zusätzliche Laufzeit.

| Lücke / vorhandener Pfad | Quelle und geprüfter Stand | Lizenz / tatsächlich nutzbarer Teil | Abweichung und Entscheidung |
|---|---|---|---|
| Gemeinsame Ausführung, Speicherung, sichere Zustellung: `pipeline.js`, `store.js`, `browser-runner.js`, `shared.js`, `platforms.js` | [YOLO-Basis `d018c6a9`](https://github.com/iamppl-blip/chatgpt-yolo/tree/d018c6a9402685bf9bb90bd508988267c5895be8), eigene Baseline oben | MIT; atomare Store-Grenze, technische Reservierung, Composer-/Sichtbarkeitsprimitiven; Lizenz und `NOTICE.md` vorhanden | **BEHALTEN.** Keine zweite Queue oder Laufzeit. Benötigte gemeinsame Dateien bleiben auch bei Entfernung des separaten YOLO-Produkts erhalten. Marketing-GSAP ist laut NOTICE kein MIT-Laufzeitbestandteil. |
| Neue/temporäre Chats, Modell, Thinking und Personalisierung: `browser-binding.js`, `browser-page.js`, `picker.js` | [Bereitgestellter Exporter 3.1.0 DE](../../references/chatgpt-exporter/README.md), SHA-256 `c3df2b5c09f7d931aead41bb672cda0daa548cd644fecab18069b40f9780a1d4`; native Funktionen Zeilen 13996–14364 | MIT im Userscript-Kopf; `chatScope`, native Zustandsleser, gebundene Menüs, `chatSelectModel`, `chatSelectTemporary` gezielt geprüft | **ADAPTIEREN** in Task 6. Vorhandene Dokument-/Visit-/Reservierungs- und Entwurfsprüfungen erhalten. Nur ausdrücklich neue Chats umstellen; `transition` ist noch kein verifizierter Abschluss. Keine automatische Userscript-Steuerung. |
| Herkunft des Exporters, kein identischer Community-Build | Öffentlicher Exporter [`8a79b850`](https://github.com/pionxzh/chatgpt-exporter/blob/8a79b8509a157a28fc7094cd3400de62ba5658ac/package.json), [Lizenz](https://github.com/pionxzh/chatgpt-exporter/blob/8a79b8509a157a28fc7094cd3400de62ba5658ac/LICENSE), 09.12.2026 | MIT, Pionxzh; öffentliche Paketversion 2.42.1; eigener Preact/React-/JSZip-/snapdom-/Markdown-Stack | **Herkunftsreferenz.** Nicht mit der lokalen Community-Version 3.1.0 oder dem früheren Picker-Hash gleichsetzen. Keine vollständige Abhängigkeitskette übernehmen. |
| Quellenübertragung und Kontext: vorhandene `promptSources`, RESPONSE und Handoff-Identität | Lokaler Exporter: `exportToMarkdown` 11783–11802, `generateZip` 11841–11859, `conversationToMarkdown` ab 11860 | Wiederverwendbare Idee: tatsächlichen Promise-Abschluss abwarten, Sprecher-/Nachrichtenfolge und Abbruch vom Erfolg unterscheiden | **Muster ADAPTIEREN**, Akquisition **NICHT ÜBERNEHMEN**. `fetchConversation`, Session-Token, private Conversation-/Datei-/Projektpfade, Fetch-Hooks und Routerdaten sind kein nativer Export. Task 7 nutzt einen gemeinsamen autorisierten `driver.readSource`; unvollständiger Verlauf bleibt `INCOMPLETE`. |
| Sichtbarer Composer und Antwortzustand: `platforms.js` / `browser-page.js` | Prompt Stacker [`f0a860ea`](https://github.com/thegreatLUCY/prompt-stacker/blob/f0a860ea1a2c4db01ffae5905651be4632218c42/content.js), v1.6.3; [`busy-lock.js`](https://github.com/thegreatLUCY/prompt-stacker/blob/f0a860ea1a2c4db01ffae5905651be4632218c42/busy-lock.js) | MIT, thegreatLUCY; bereits übernommene ProseMirror-/Antwortkörper-/Turn-/Sichtbarkeitsmuster; vollständiger Lizenztext unten | **BEHALTEN**, keine fremde Sendeschleife. Hidden-Fallback, nicht atomares read-then-write-Lock und private API-Pfade aus `library.js`/`thread.js` passen nicht. Beobachtung ersetzt keine Turn-Identität. |
| Canvas, Gruppen, History: vorhandene `visual-workflow.jsx` / Modellfunktionen | Installiert `@xyflow/react` 13.0.3 / `@xyflow/system` 1.0.1; [offizielle Subflows](https://reactflow.dev/learn/layouting/sub-flows); Repo-HEAD `b3d570725e1e36cfe380417a417159a444c2ac3c` separat vom Paket geprüft | MIT, webkid GmbH; kontrollierte Nodes/Edges, relative Gruppenpositionen, Handles. Installierte Quellen und LICENSE sind für die Paketversion maßgeblich | **BEHALTEN.** Render-Gruppen ersetzen keine Ausführungsgruppen. Vorhandenen Inspector, History und Statusprojektion erweitern; kein zweiter Editor oder State-Store. |
| Automatisches Layout: bestehendes `placeSteps` | Dagre 3.1.4, [`496afb7f`](https://github.com/dagrejs/dagre/blob/496afb7f9b567f9c39cc83124f067ae30d3ffa31/demo.html); installierte Source Map `lib/layout.ts` geprüft | MIT, Chris Pettitt; `@dagrejs/graphlib` 4.0.8 MIT. Rekursive Cluster-/Proxy-Kantenlogik in dieser Version vorhanden | **BEHALTEN.** Aktueller Studio-Pfad platziert flache Schritte mit Gruppenbounds. [Allgemeine Layoutwarnung](https://reactflow.dev/learn/layouting/layouting) rechtfertigt keinen Austausch ohne konkrete Fehlreproduktion. |
| Vergleich komplexerer Layout-/Editorlösungen | [ELK.js `ac0e4e26`](https://github.com/kieler/elkjs/blob/ac0e4e26958683be9b4cfd99a7c3f8f7c7a29300/src/js/elk-api.js), 0.13.0; [Rete `2aae1995`](https://github.com/retejs/rete/blob/2aae19950180dc12725306f06c0440f64473bd21/src/editor.ts), 2.0.6 | ELK: EPL-2.0 ODER GPL-3.0-or-later, eigener Worker-/Promise-Pfad; Rete: MIT, eigene mutable Node-/Connection-Verwaltung und Signal-Pipeline | **NICHT ÜBERNEHMEN.** Keine belegte Lücke rechtfertigt neue Worker-/Editor-Integration oder Migration vom vorhandenen React-Flow-/Dagre-Pfad. |
| Technische Recovery und Übergabe: vorhandener Runner-/Bootstrap-Pfad | [Evolution404 `571a269e`](https://github.com/Evolution404/chatgpt-yolo/blob/571a269ee6206f698ffe82b614d744cb44f2f29b/command-runtime.js); [Handoff `5f2d3f95`](https://github.com/paragpandyareal/handoff/blob/5f2d3f95ad7a5260441a9fc1fcddb9e25fb10e82/content.js) und jeweilige `background.js`/`tab-supervisor.js` | Beide MIT. Begrenzte Browseraufrufe sind als Muster brauchbar; dafür existieren eigene Zeit-/Identitätsgrenzen | **Keine weitere Recovery-Laufzeit.** Allgemeine Chatstartseite belegt kein Projekt. Handoff speichert Übergabetext dauerhaft und behandelt Streaming-Timeout als Abschluss; beides passt nicht zu Tasks 7/9. |
| DE/EN, Theme, Einstieg und Fehleranzeige | Eigene React-Oberfläche, vorhandene CSS-Tokens und zugängliche native Controls | Eigener gemeinsamer Textkatalog und gespeicherte Sprachwahl; vorhandene UI-/Statuscodes weiterverwenden | **BEHALTEN/ERGÄNZEN** in Task 11. Keine Übersetzungs-, Designsystem- oder Zustandsbibliothek nötig. Studio ist gemäß zusätzlichem Nutzerauftrag das einzige Produkt (Task 12). |

### Grenzen der Wiederverwendung

Die vollständige Nutzerreferenz hat 15.178 Zeilen und den oben verifizierten Hash. Sie bleibt unverändert außerhalb von `packageEntries`; der Builder übernimmt nur benötigte eigene Module und erzeugt `VISUAL-LICENSES.txt` aus den tatsächlich gebündelten Paketen. Der frühere Picker-Quellstand mit Hash `da8eaf45…` wird nicht nachträglich als bytegleich ausgegeben; Details in [picker-provenance.md](picker-provenance.md).

Die Exporter-Projektauswahl nutzt private Exportlisten und belegt keine native Projektanlage. Die [offizielle Beschreibung temporärer Chats](https://help.openai.com/en/articles/8914046-temporary-chat-in-chatgpt) beschreibt native Personalisierungsoptionen; der Adapter darf sie nur bei tatsächlich beobachteter Verfügbarkeit verwenden. Die [Kontoexport-Anleitung](https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data) belegt keinen sofortigen programmgesteuerten Einzelchat-Export. Native Projektanlage, vollständige Verlaufs-/Dateiquellen und reale Zustimmungsoberflächen bleiben gesonderte Implementierungs- und Verfügbarkeitsnachweise.

Keine authentifizierte Live-Prüfung, kein neuer Windows-Lauf und kein vollständiger externer Paket-Sicherheitsaudit wurden hier durchgeführt. Keiner dieser offenen Nachweise wird aus einer Node-Fixture oder aus früheren Berichten abgeleitet.

## Historische Ausgangsprüfung vom 08.12.2026

Geprüft am 08.12.2026 unter Windows mit Node.js 24.21.0 und npm 12.1.0. Der Git-Zweig `orchestrator-minimal` basiert auf `d018c6a9402685bf9bb90bd508988267c5895be8`. `git status --short` war nach dem Klonen leer. `git remote -v` zeigte als `origin` für Fetch und Push `https://github.com/iamppl-blip/chatgpt-yolo.git`. Der Zweig ist lokal.

## Historischer Integrationsstand 0.3.1 (09.12.2026)

Die vorher vorhandenen, noch nicht eingecheckten Studio-Änderungen wurden im separaten Zweig `visual-studio-implementation` zuerst als `0f43f7a` gesichert. Die folgenden älteren Tabellen dokumentieren Recherche und frühere Pakete. Aussagen über ausschließlich manuelles Senden oder fehlenden DOM-Zugriff gelten nicht für das aktuelle Paket.

| Funktion | Tatsächliche Integration in 0.3.1 |
|---|---|
| Grafischer Editor | Bestehendes `@xyflow/react` 13.0.3 und `@dagrejs/dagre` 3.1.4 weiterverwendet. React 19.3.1 und esbuild 0.28.2 sind im Lockfile festgelegt. Kein neuer Graph- oder Agentenrahmen. Die tatsächlich gebündelten Paketlizenzen werden beim Build gesammelt. |
| Composer und sichtbare Zustellung | Vorhandenes YOLO-`platforms.js` als Adapter. `browser-page.js` übernimmt eng begrenzte aktuelle Selektor-/Sichtbarkeitsmuster aus Prompt Stacker, Commit `f0a860ea1a2c4db01ffae5905651be4632218c42`: ProseMirror, Antwortkörper, Turn-Zustand und ausgeblendete Steuerelemente. Die fremde Sendeschleife und nicht atomare Sperre wurden nicht übernommen. |
| Modell und Thinking | Der schon integrierte lokale Tampermonkey-Picker bleibt die Grundlage. Er wird vor jeder automatischen Nachricht verwendet, an die konkrete Reservierung gebunden und erneut gelesen. Die lokale Quelldatei bleibt unverändert. Herkunft und ursprüngliche Lizenz: `picker-provenance.md`. |
| Zeitgemäße Picker-Recherche | Oracle, Commit `571006809126f1669768b7867d1ac53b64ceb49a`, wurde als aktuelle Referenz untersucht. Sein großer CLI/CDP-Picker wurde nicht eingebaut. Die Recherche ist kein Nachweis, dass jede neue reale ChatGPT-Darstellung unterstützt wird. |
| Chatwechsel | Evolution404, Commit `571a269ee6206f698ffe82b614d744cb44f2f29b`, wurde geprüft. Seine allgemeine Startseiten-Bindung erfüllt die Projektanforderung nicht. Deshalb wurde der vorhandene Studio-Core um einen kleinen budgetierten Übergabevorgang erweitert; es wird nicht behauptet, dessen komplettes `rollover.js` übernommen zu haben. |
| Ausführung | `browser-binding.js`, `browser-runner.js`, `browser-page.js` und `browser-worker.js` integrieren sichtbare Browseraktionen in die vorhandene Core-Reservierung. Der Core bleibt die einzige Quelle für Abhängigkeiten, Budgets, Resultate und Freigaben. Kein zweiter Runner oder externer Dienst. |
| Nicht übernommen | Handoff, AI Auto Continue, ChatSequel, Carry On und chatgpt.js wurden nicht als weitere Laufzeit eingebunden. Für ChatSequel lag kein verifizierter wiederverwendbarer Quellcode vor; Carry On war unter „All Rights Reserved“ gelistet. Der archivierte GitHub-Auftritt von chatgpt.js verweist auf GitLab und ist allein kein Beleg einer Einstellung des Projekts. |

Aktuelle Tests belegen Core- und Modulverhalten unter Node sowie VM-Grenzen zu Chrome. Das kompilierte Paket wird gegen seine Quelldateien geprüft. Eine tatsächlich installierte Browserausführung, ein authentifizierter ChatGPT-/Space-Lauf und ein 24-Stunden-Dauerlauf sind für dieses Paket noch nicht nachgewiesen. Die 172er-Abnahme darf vorhandene historische Browser- oder Live-Belege deshalb nicht übernehmen.

### Lizenz der übernommenen Prompt-Stacker-Muster

Quelle: https://github.com/thegreatLUCY/prompt-stacker/blob/f0a860ea1a2c4db01ffae5905651be4632218c42/LICENSE

MIT License

Copyright (c) 2026 thegreatLUCY

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Frühere gezielte Nachprüfung am 09.12.2026

| Quelle | Befund für das Visual Workflow Studio |
|---|---|
| [YOLO-Basis](https://github.com/iamppl-blip/chatgpt-yolo/tree/d018c6a9402685bf9bb90bd508988267c5895be8), [zweiter Fork](https://github.com/axelisaac-coding/chatgpt-yolo/commit/3ac88643eb57cf98777889e8c6f62f184094c1a0) | MIT. Der Original-Endpunkt liefert weiterhin 404. Der neuere Fork-Commit vom 06.12.2026 ergänzt nur eine Markdown-Testdatei. Bewährte URL-Identität, Speicherung und sichere Reload-Entscheidung stammen aus der lokalen YOLO-Basis. |
| [Evolution404 v1.2.0](https://github.com/Evolution404/chatgpt-yolo/releases/tag/v1.2.0), [Rollover-PR #1](https://github.com/Evolution404/chatgpt-yolo/pull/1), [Folgekorrektur](https://github.com/Evolution404/chatgpt-yolo/commit/571a269ee6206f698ffe82b614d744cb44f2f29b) | MIT. Der Tab-Supervisor begrenzt ausstehende Browseroperationen. `launch.js` nutzt dieses Muster beim gezielten Picker-Aufruf und versieht den Eingriff zusätzlich mit einem Ablaufzeitpunkt. Der Fork koppelt seinen automatischen Chatwechsel an einen generischen Zielchat und seine Folgekorrektur an einen absoluten 27-Minuten-Timeout. Für die Studio-Recovery bleiben bestätigte Zustellung, beobachtete Chataktivität und validierte Ersatzbindung maßgeblich. |
| [Prompt Stacker #5](https://github.com/thegreatLUCY/prompt-stacker/pull/5) | MIT. v1.6.2/1.6.3 beheben verdeckte Composer, falsche Projektziele und verlorene Entwürfe. Der übernommene Picker bindet den Eingriff bereits an den eindeutigen sichtbaren Composer und sperrt ihn bei einem Entwurf. Die Sendeschleife und die gemeinsam genutzte, nicht atomare Sperre wären für Studio-Reservierungen ungeeignet. |
| [Handoff](https://github.com/paragpandyareal/handoff/tree/5f2d3f95ad7a5260441a9fc1fcddb9e25fb10e82), [AI Auto Continue v1.3.2](https://github.com/DayDayUpGamer/AIAutoContinue/releases/tag/v1.3.2) | Beide MIT. Unveränderte Quellstände. Handoff übergibt an eine allgemeine Zielseite. AI Auto Continue verwaltet begrenzte Fortsetzungen in einem Tab, ohne persistente Projektreservierungen. |
| [chatgpt.js v4.15.12](https://gitlab.com/KudoAI/chatgpt-js/-/tags/v4.15.12), [Selector-Korrekturen](https://github.com/KudoAI/chatgpt.js/releases/tag/v4.15.3) | MIT. npm und GitLab melden für v4.15.12 `d7d00d4852780f2b0dc246f769e2a13959d88516`. Die Selector-Patches beheben DOM-Drift bei Antwort und Idle-Status. Diese Signale belegen keine fachliche Zustellung. |
| [Carry On for ChatGPT](https://otterpotter.org/carry-on/), [Lizenzangabe](https://addons.mozilla.org/en-US/firefox/addon/carry-on-for-chatgpt/) | Der Hersteller beschreibt geprüfte Entwürfe und Projektkontinuität. Firefox führt v0.1.0 vom 09.10.2026 unter „All Rights Reserved“. |
| [ChatGPT Continuity Manager](https://github.com/popvarachat/chatgpt-continuity-manager/tree/2334b7722b8150adda1db4b21784e3fca07e57ad) | MIT. Relevante eigene Projekt-URL-Kanonisierung und wiederholte Sichtprüfung bei Entwurfsübergabe. Das Studio hat bereits überprüfte Chatidentität und reservierungsgebundene Wiederaufnahme. Die Integration seines Hauptseiten-Skripts würde zusätzlich die Exporter- und Transkriptpfade einführen. |
| [ChatGPT Exporter](https://github.com/pionxzh/chatgpt-exporter/tree/f39e59f6e890fba0cc1ae53e7355bee2ee69644a), [lokale Picker-Herkunft](picker-provenance.md) | MIT. Der Studio-Picker verwendet den tatsächlich vorhandenen lokalen Tampermonkey-Block im Produkt. Er kontrolliert die nativen Bedienelemente nur nach Aktivierung durch den Bediener im gebundenen Chat. |

## Ursprüngliche Kandidatenprüfung

| Quelle | Tatsächlicher Befund | Ausführung |
|---|---|---|
| [YOLO, Original](https://github.com/kartikkabadi/chatgpt-yolo) und [geprüfte Kopie](https://github.com/iamppl-blip/chatgpt-yolo/tree/d018c6a9402685bf9bb90bd508988267c5895be8) | Original über Git, GitHub-API, Raw-Lizenz und ZIP-Release nicht abrufbar. Die Kopie enthält den Originalautor-Commit vom 18.07.2026. Zweite Kopie: [identischer Commit](https://github.com/axelisaac-coding/chatgpt-yolo/commit/d018c6a9402685bf9bb90bd508988267c5895be8). Manifest und npm-Metadaten lauten 1.1.0. Der Commit ist nicht signiert. MIT in `LICENSE`, `NOTICE.md` nimmt Marketing-GSAP aus. MV3 ab Chromium 114, `alarms`, `scripting`, `storage` und ChatGPT-Hostzugriff. Ursprungstickets und Release-Attestierung waren nicht abrufbar. | Lokales `npm run package`, Chromium „Entpackte Erweiterung laden“ aus `dist/yolo`. Befunde in [baseline.md](baseline.md). |
| [Prompt Stacker](https://github.com/thegreatLUCY/prompt-stacker/tree/f0a860ea1a2c4db01ffae5905651be4632218c42) | MIT, MV3 1.6.3, Stand 29.11.2026. `content.js` speichert eine gemeinsame Queue und unterstützt Ketten, Variablen und einen generischen neuen Chat. `busy-lock.js` beschreibt sein nicht atomares Sperrverfahren. `library.js` und `thread.js` greifen auf private ChatGPT-Schnittstellen einschließlich Session-Zugriff zu. Fünf Plattformen über deklarierte Content-Scripts trotz alleiniger expliziter `storage`-Permission. [Blocker aus Issue #3](https://github.com/thegreatLUCY/prompt-stacker/issues/3) geschlossen. | Unveränderter Quellstand lokal `npm test` mit Exit 0. Entpackte Installation aus dem Repo vorgesehen. |
| [Handoff](https://github.com/paragpandyareal/handoff/tree/5f2d3f95ad7a5260441a9fc1fcddb9e25fb10e82) | MIT, MV3 2.0.0, Stand 10.04.2026. `activeTab`, `storage`, `tabs`, `scripting`, vier Chat-Hosts. `content.js` erfasst Summary und letzten Austausch aus dem DOM und sendet selbst. `background.js` öffnet die ChatGPT-Startseite und hält nur eine Übergabe pro Plattform. Projektzugehörigkeit fehlt. Keine offenen Issues beim Abruf. | `node --check` für die drei Laufzeit-Skripte, Exit 0, kein Testskript. Entpackte Installation aus dem Repo vorgesehen. |
| [AI Auto Continue](https://github.com/DayDayUpGamer/AIAutoContinue/releases/tag/v1.3.2) | MIT plus NOTICE, MV3, Tag v1.3.2 / `b9174ddd728eb5c20a44b12c6bae13c603099c53`, 14.08.2026. `activeTab`, `scripting`, `storage`. Service Worker injiziert `src/content/`. `core.js` setzt begrenzte einfache Fortsetzungen um, `adapters.js` enthält die ChatGPT-Beta. Ausführung im Speicher, Gesprächswechsel beendet sie. Keine persistente projektbezogene Auftragszuordnung. Keine offenen Issues beim Abruf, vier Dependabot-PRs. | 74 Tests sowie Verify und Audit in der Kandidatenprüfung erfolgreich. Gepackte Browser-Downloads im Release dokumentiert. |
| [chatgpt.js auf GitHub](https://github.com/KudoAI/chatgpt.js/commit/43f377e0485c3ca8eaaf1cb8363fc8b03afd602c) und [GitLab-Nachfolger](https://gitlab.com/KudoAI/chatgpt-js/-/commit/4b7a11bbebe56f58817b09708e9ae5bd6dfab953) | MIT. Verifizierter GitHub-Commit `43f377e0485c3ca8eaaf1cb8363fc8b03afd602c`, v4.15.6 vom 10.08.2026. GitLab-Commit `4b7a11bbebe56f58817b09708e9ae5bd6dfab953`, v4.15.12 vom 14.10.2026 UTC. [`send`](https://github.com/KudoAI/chatgpt.js/blob/43f377e0485c3ca8eaaf1cb8363fc8b03afd602c/src/chatgpt.js#L1738-L1750) überschreibt den Composer und sendet per synthetischem Event. [`sendInNewChat`](https://github.com/KudoAI/chatgpt.js/blob/43f377e0485c3ca8eaaf1cb8363fc8b03afd602c/src/chatgpt.js#L1845-L1850) nutzt den allgemeinen neuen Chat ohne Projektprüfung. [`getLastResponse`/`getChatData`](https://github.com/KudoAI/chatgpt.js/blob/43f377e0485c3ca8eaaf1cb8363fc8b03afd602c/src/chatgpt.js#L800-L816) benötigen Session-Token und private Endpunkte. Der Idle-Beobachter liefert keine fachlichen Belege. | Statische Quellprüfung beider Revisionen. `NOT_NEEDED`. Keine Installation oder Ausführung. |
| [Evolution404 YOLO-Fork](https://github.com/Evolution404/chatgpt-yolo/tree/571a269ee6206f698ffe82b614d744cb44f2f29b) | MIT, Stand 20.09.2026, gleicher Vorfahr `d018c6a9`. `rollover.js` baut Startseiten-Ziel, `command-runtime.js` erfasst Modellantwort und sendet Fortsetzung. Kein Nachweis der Projektzugehörigkeit. | Quellprüfung, kein Funktionslauf. |
| ChatSequel | Kein verifizierter Open-Source-Quellcode mit Lizenz vorliegend. | Nicht eingebunden. |

## Historische Wiederverwendung bis 0.3.0

| Funktion | Entscheidung | Quellpfad und Konsequenz |
|---|---|---|
| Persistente Queue, Pausieren, Stoppen, Wiederherstellung | `REUSE_AS_IS` im Upstream-Test | `queue.js`, `background.js`, `coordinator.js`, `lifecycle.js`, `command-runtime.js`. Node-Fixtures prüfen Claim, Zustellschutz, Retry und Sperren. Originaler automatischer Sender bleibt außerhalb des Pilotpakets. |
| Stabile Chat-ID, Budgetprüfung, lokaler Speicher | `REUSE_AS_IS` im Pilotpaket | Unveränderte `config.js` und `shared.js`, konkret `pageId`, `isDurablePageId`, `limitStatus`, `storageGet`, `storageSet`. Das Paket enthält MIT-Lizenz und NOTICE. |
| Rollenprompt und fachlicher Zustand | `CONFIG_ONLY` für Arbeitsverträge | Native Space-Seiten und generische Rollen-Prompts liefern Aufträge, Quittungen und Checkpoints. `commands.js` `/handoff` setzt den Chat weder um noch prüft es das Projekt. |
| Bestätigter Versand und fester Projektwechsel | `MINIMAL_PATCH` als eigener Einstieg im gleichen Repo | Lokale Reservierung, Rolle/Generation, persistiertes Budget, manuell belegte Projektmitgliedschaft und prüfbarer Entwurf. Die Originalwarteschlange und Hostintegration bleiben unverändert. Das bestätigte Paket hat keinen DOM-Zugriff. |
| Andere Warteschlangen, Handoff und externe Agentenplattformen | `NOT_NEEDED` | Keine zweite Sendeschleife und keine Übernahme aus Prompt Stacker, Handoff oder Auto Continue. |

Auslöser für die Ergänzung waren der fehlende persistente Space-Auftragsschlüssel, die fehlende Rollen-/Projektbindung, das Fehlen eines bestätigten Chatwechsels und die benötigte Trennung von Entwurfserstellung und Webzustellung. Im freigegebenen Weg ist niemand im Chat aktiv, bevor der Bediener den Zielchat und dessen Scope geprüft und im Chat selbst gesendet hat.
