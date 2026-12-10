# Quellprüfung und Wiederverwendung

Geprüft am 08.12.2026 unter Windows mit Node.js 24.21.0 und npm 12.1.0. Der Git-Zweig `orchestrator-minimal` basiert auf `d018c6a9402685bf9bb90bd508988267c5895be8`. `git status --short` war nach dem Klonen leer. `git remote -v` zeigte als `origin` für Fetch und Push `https://github.com/iamppl-blip/chatgpt-yolo.git`. Der Zweig ist lokal.

## Aktueller Integrationsstand 0.3.1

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
