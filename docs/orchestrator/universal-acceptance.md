# Abdeckung der Studio-Vision und historischer 172-Punkte-Katalog

## Aktuelle Arbeitsbaseline — 10.12.2026

Baseline: `4c41bb5c9be946129a21e1885cb79fd5003109ee`, Tree `bbc1fd7fe38e44d375b3cc5184032d54e37b8004`, Branch `feat/universal-visual-workflow-studio`. [Quellenprüfung](source-audit.md#arbeitsbaseline-vom-10122026--task-1--issue-6) dokumentiert Herkunft, aktuelle Befehle und tatsächliche Exitcodes. Der bestehende [Implementierungsplan](../superpowers/plans/2026-12-10-universal-visual-workflow-studio.md) bleibt die einzige Aufgabenplanung; diese Matrix verbindet Vision, vorhandene Funktionen, vorhandene Tests und Restarbeit.

**Aktuelle Baseline:** Abhängigkeiten Exit 0; `npm test` 428/428, Exit 0; Paketbau 30 Dateien, Exit 0; erster Release-Gate Exit 2 wegen fehlendem ZIP. Nach Paketbau und erfolgreicher Archivierung scheitert der Gate erneut mit Exit 2 am hiesigen GNU-tar-ZIP-Leser; separate Python-ZIP-Prüfung bestätigt alle 30 deklarierten Quelldateien bytegenau. Keine dieser Gate-Ausführungen erreicht die vollständige Abnahme. Die vorhandene Suite besteht, vier zusätzliche synthetische Reproduktionen decken jedoch fehlende Wechselwirkungen auf. Keine authentifizierte Browser-, Installations-, Export-, Projektanlage- oder Live-Freigabeprüfung wurde durchgeführt. Ein historisches PASS ist deshalb keine erneute Freigabe und kein Nachweis der erweiterten Vision.

### Task 2 / Issue #7 — Konfiguration und Validierung

Auf der oben festgehaltenen Baseline ergänzt Task 2 einen gemeinsamen Parser/Resolver für Modell/Thinking, Ausführung, Chattyp, Freigaben, Verzögerung, Recovery und Hilfschats. `Core.apply(..., {type:"pipeline/validate", plan})` liefert strukturierte ERROR-/PENDING-Hinweise ohne Bestätigung, Browserzugriff oder Speicheränderung. Bestehende URLs migrieren zu EXISTING-Ziel und technischer Bindung; geplante NEW-Ziele besitzen keine erfundene Adresse oder Chatkennung. OBSERVE kann ohne Prompt die nächste oder ausdrücklich die aktuelle vollständige Antwort wählen. Effektive Einstellungen stehen in `pipeline/view` unter `steps[].expected` bereit.

**Frische Codebelege:** `node --test tests/orchestrator-preferences.test.js tests/orchestrator-pipeline.test.js tests/orchestrator-store.test.js` — 34/34, Exit 0. `npm test` — 447/447, Exit 0. `git -c core.whitespace=blank-at-eol,blank-at-eof,space-before-tab,cr-at-eol diff --check` — Exit 0. Der erste vorgeschriebene RED-Lauf hatte 15 bestandene und 9 erwartete fehlgeschlagene Fälle, Exit 1. Zusätzliche gezielte RED/GREEN-Zyklen decken restriktive Lock-Kombinationen, persistierte OBSERVE-Sendereservierungen und alte URL-Projektionen wiederverwendeter NEW-Pläne ab.

Die einschlägigen Tests heißen `workflow settings inherit each nested field in group order and preserve false, zero and null inheritance`, `permission locks cap allowances without forcing automation or expanding a smaller reload limit`, `legacy URL bindings migrate at load, add, preview, update and restore through the same normalization`, `a persisted OBSERVE action cannot recover or begin an old send reservation` und `validating fresh and invalid imported plans does not initialize or write storage`. Die bestehenden Zustell-/Handoff-/Restore-Tests sind im Gesamtbestand enthalten; native Verifikation bleibt auf Modell/Effort beschränkt.

**Beleggrenze:** Die Schema- und Vererbungsarbeit ist vorhanden. Neue Chats erstellen/binden, temporäre Optionen nativ prüfen, OBSERVE ausführen und physische Chats gemeinsam serialisieren folgen in Tasks 3/6/7; die entsprechenden neuen Aktionen bleiben im bisherigen Sendepfad inaktiv. Native Zustimmungsbehandlung und konfigurationsgesteuerte Recovery folgen in Tasks 8/9. Keine Live-ChatGPT-Verfügbarkeit wurde behauptet oder durch Tests ausgelöst. Unabhängiger Task-Review steht separat bei der Koordination.

### Task 3 / Issue #8 — Zusammensetzbare Ausführung und optionale Grenzen

Ausgehend von Task-2-Commit `4dcace71a86d97b6d62c4ffe4bb91d3fca68aeae` bestehen nun optionale Budgets/Parallelitätsgrenzen, Wiederholungen oberhalb 32 sowie ausdrücklich unbegrenzte Schritt-, Gruppen- und Root-Zyklen. Fehlende Wiederholung bleibt 1; endliche Bestandsbudgets und technische Versuchsgrenzen bleiben erhalten. Root-/Gruppen-/Schrittzyklen teilen Scope-, Event-, Ticket- und Ergebnisprüfung; ALL/ANY und Ergebnisrouten bleiben kombinierbar. Die Root-Abbruchbedingung ist `plan.repeatWhile:{step,equals}`.

Gemeinsam konfigurierte physische Chats werden über den bestehenden atomaren Store serialisiert. Nur nachweislich nie gestartete Reservierungen dürfen bei Pause ihren aktiven Anspruch suspendieren und später mutierend ohne erneuten Verbrauch zurückerwerben; unklare oder bereits gestartete Zustellungen bleiben geschützt. Handoff-Zielansprüche decken beobachtete native Chat-/Dokumentidentität, URL-Promotion, Restore und die letzte Runner-Autorisierung ab. OBSERVE besitzt eigene `observeReady`-/`observe`-/`observed`-Schnittstellen samt monotoner Antwortidentität, unabhängig von Sendebelegen und Budget. Wiederholte Beobachtung kann dieselbe abgeschlossene Antwort nicht erneut verbrauchen.

**Historischer Implementiererstand vor Review:** Die sieben betroffenen Suiten mit 131/131 und `npm test` mit 485/485 (je Exit 0) gehören zum initialen Task-3-Commit `0b2c46108e870ef790b4d6c64883e11e1f84233e`. Der erste vorgeschriebene RED-Lauf ergab 62/65, Exit 1; die damalige Vollsuite erforderte die Anpassung einer alten exakten Metrik-Erwartung an das zusätzliche `observed`-Feld. Diese Zahlen sind keine Verifikation der Review-Korrekturen.

**Abgeschlossener Task-3-Prüfstand:** Nach einer Korrekturrunde sind Spezifikation und Codequalität unabhängig freigegeben. Die Koordination prüfte den finalen Baum frisch mit `npm test`: **504/504, Exit 0**. Veröffentlicht als [`b7acbdafc2f025e209ef8305e5f58c64fe26a42c`](https://github.com/ErpeUser/chatgpt-web-orchestrator/commit/b7acbdafc2f025e209ef8305e5f58c64fe26a42c), Baum `73e47cd6b18782ef67b06f1cc9d9de9fb7e46bc0`; [Issue #8](https://github.com/ErpeUser/chatgpt-web-orchestrator/issues/8) ist abgeschlossen.

Die gezielten Fälle umfassen 35 Root-/Schrittrunden mit Stop-Route, verschachtelte ALL/ANY-Zyklen, 225 Sendeschleifen bei parallel offenem altem Auftrag und 210 reine Beobachtungen. Archive und detaillierte Verbrauchszuordnungen bleiben jeweils bei höchstens 200; Aggregate behalten verbrauchte Reservierungen einschließlich Retries und entfernter Agenten. Archivierte technische Datensätze enthalten keine Antwortkörper. Ein tatsächlicher FormData→Modellkopie→Core→JSON/Restore-Roundtrip belegt unbegrenzte vorhandene Zahlenfelder.

**Beleggrenze:** Native Beobachtungs-/Chatbindungsdriver folgen Tasks 6/7, die vollständige Behandlung vorübergehender aktueller Antwortdaten Task 7; die nachfolgend dokumentierte RESPONSE-Reproduktion ist damit noch nicht vollständig geschlossen. Vollständige neue sichtbare Editor-Funktionen bleiben Task 11 / Issue #16. Keine Live-ChatGPT-, Installations- oder Release-Freigabe wurde ausgeführt; der unabhängige Code-/Spezifikationsreview ist wie oben dokumentiert abgeschlossen.

### Task 4 / Issue #9 — Zeitbedingungen und wiederkehrender Start

Auf dem veröffentlichten Task-3-Baum ergänzen bestehender Core/Store/Runner Schrittverzögerungen, verzögerte Gruppeneintritte und ausdrücklich eingeschaltete Termine. Der tatsächliche manuelle/geplante Aktivierungszeitpunkt und der erste gültige ALL-/ANY-Auslöser bleiben über Polling und Wiederherstellung erhalten. Gruppentore gelten einmal je Zyklus, Gruppen-Ergebnisrouten verwenden ein bestimmtes Mitglied und Ausgänge warten auf den letzten erforderlichen Zyklus. Die genauen Schnittstellen und Entscheidungen stehen einmalig im [Task-4-Abschnitt des bestehenden Plans](../superpowers/plans/2026-12-10-universal-visual-workflow-studio.md#task-4-zeitbedingungen-und-wiederkehrender-start).

**Historischer Implementiererstand vor Review (initialer Task-4-Commit `2e6cbb9`):** `node --test tests/orchestrator-pipeline.test.js tests/studio-browser-runner.test.js tests/studio-browser-worker.test.js tests/orchestrator-store.test.js tests/visual-workflow-model.test.mjs tests/orchestrator-pipeline-recovery.test.js tests/workflow-studio-invariants.test.js` — **175/175, Exit 0**. `node --test tests/orchestrator-acceptance.test.js` — **15/15, Exit 0**. Abschließendes `npm test` — **530/530, Exit 0**. `node --check` für die vier geänderten Produktmodule und CRLF-bewusster Diff-Check — Exit 0. Der erste Gesamtlauf mit 529/530, Exit 1, erkannte eine rückwärts laufende alte Acceptance-Testuhr; der korrigierte Test prüft ausdrücklich die Grenze vor/nach der bestätigten Antwort.

Die Fälle `ALL takes the latest prerequisite while ANY keeps its first trigger through restore`, `group trigger delay is paid once and group exit waits for the final applicable cycle` und `nested group gates share ALL and ANY timing and preserve their latch through restore` prüfen die Zeitbasis unabhängig vom Polling. `two stores atomically claim one scheduled occurrence and reopening preserves the due marker`, der Zwei-Runner-Test und `VM worker resumes one overdue scheduled run after lost alarms and stop suppresses stale wake` belegen Deduplizierung, Wiederherstellung, höchstens einen verspäteten Durchlauf und das Ausschalten weiterer Termine. Konfiguration/Import aktivieren keinen Termin; ein freigegebener Einmaltermin kann durch KI-Änderung weder vorgezogen noch wiederkehrend werden. Ein geplanter Neustart setzt auch im ersten Zyklus bedingt abgeschlossene Untergruppen zurück. Vorhandene aktive Zustellbelege bleiben bei Änderungen des Termin-Scopes geschützt.

**Beleggrenze:** Die bestehende Statusdarstellung zeigt Wartezeitpunkte, vorhandene Modelloperationen erhalten die Zeitkonfiguration. Vollständige sichtbare Gruppen-/Zeitplanfelder und Portabilitätsbedienung folgen Tasks 10/11. Timer und native Alarme sind Weckhinweise; ein schlafender Browser garantiert keine pünktliche Ausführung. Mehrfachauswahl und globaler Notstopp waren in diesem Task-4-Stand noch offen; die nachfolgenden ursprünglichen Reproduktionen sind kein Task-4-Behebungsnachweis. Alle neuen Belege verwenden synthetische Daten und Chrome-Fakes, keine produktiven Chataktionen und keine Live-Browserfreigabe. **Abgeschlossener Task-4-Prüfstand:** Nach zwei unabhängigen Korrekturrunden (Zeitanker übersprungener Gruppen und Auflösungsmemoisierung je Auswertung) sind Spezifikation und Codequalität freigegeben. Die Koordination prüfte den finalen Baum frisch: `npm test` **535/535, Exit 0**. Veröffentlicht als [`e8272e2eecf1c3a635b1c336e2d92ffcca9b0123`](https://github.com/ErpeUser/chatgpt-web-orchestrator/commit/e8272e2eecf1c3a635b1c336e2d92ffcca9b0123), Baum `2418a3cecad75b0b0e6da08cf73e5664a276da61`; [Issue #9 ist abgeschlossen](https://github.com/ErpeUser/chatgpt-web-orchestrator/issues/9#issuecomment-7583872582). Die früheren 530/530 gehören unverändert zur ersten Implementierung.

### Task 5 / Issue #10 — Teil-Ausführung, Nutzerkontrolle und globaler Stopp

Auf dem veröffentlichten Task-4-Baum definiert die bestehende Editor-Auswahl die dauerhaft gespeicherten `stepIds`. Gewählte Gruppen werden in ihre Schritte aufgelöst; ausgewählte manuelle Schritte sind ausdrücklich freigegeben. Fehlende Voraussetzungen bleiben sichtbar, ohne einen nicht gewählten Vorgänger zu starten. Alte LOADING-/RESERVED-Aufträge, Wiederherstellung und neue Reservierungen beachten denselben Umfang. Erneute Ausführung einer abgeschlossenen Teilmenge erhält unabhängige Abschlüsse, laufende Tickets, Ansprüche und Verbrauch; die spätere Quittung eines unabhängigen Auftrags wird auch nach Runner-Neukonstruktion verarbeitet.

Globale, Workflow-, Gruppen-, Schritt- und Agentensteuerung wirken über dieselbe Core-Autorität vor allen neuen nativen Effekten. StopAll widerruft unmittelbar lokal und dauerhaft im atomaren Store, unabhängig von einer wartenden Runner-/Picker-/Clipboard-Promise. Zwei Runner, Neustarts und alte Runtime-Schreibvorgänge können den Stopp nicht aufheben; automatische Termine bleiben aus. Nur ausdrücklicher Start bzw. erneutes Einschalten des betreffenden Zeitplans gibt die passende Ausführung wieder frei. Bereits ausgegebene native Aktionen können nicht zurückgenommen werden. Rein lesender Quittungsabgleich bereits versandter Arbeit in einem offenen Chat bleibt möglich; Tabanlage, Reload, Modell-/Composeränderungen, Handoff-Bindung und Folgesendungen bleiben gesperrt.

KI-Vorschläge behalten ihre Ursprungsrevision und reservierte Freigabe. Die bestehenden `preview/update`- und KI-Berechtigungsgrenzen werden vor sofortiger wie zurückgestellter Anwendung erneut geprüft; ältere Antworten überschreiben keine neuere Nutzerentscheidung. Manuelle Entwürfe und neue Nutzernachrichten pausieren den betroffenen Chat bis zur ausdrücklichen Fortsetzung. Die genauen Steuerungsschlüssel, serialisierten Worker-/Seiten-/Toolbar-Nachrichten und Task-6-Anschlüsse stehen im [Task-5-Abschnitt des bestehenden Plans](../superpowers/plans/2026-12-10-universal-visual-workflow-studio.md#task-5-teil-ausführung-änderungen-pause-und-globaler-notstopp).

**Codebelege vor unabhängigem Review:** Die gezielte Ausgangsprüfung der drei Task-5-Reproduktionen schlug auf `e8272e2` mit Exit 1 fehl. Neue vertikale RED/GREEN-Slices prüfen den tatsächlichen Core/Store/Runner, die verpackten Worker-/Launch-Module, serialisierte Seitennachrichten, Picker und UI-Aktionsdaten. Der erste Gesamtlauf **564/564**, die erste betroffene Prüfung **226/226** und der 30-Dateien-Paketbau waren erfolgreich; anschließend wurde der bislang unterdrückte lesende Bootstrap-Abgleich nach Stop mit einer weiteren RED/GREEN-Regression korrigiert. Auf diesem korrigierten Produkt-/Teststand: elf betroffene Suiten **227/227**, `npm test` **565/565**, `npm run package:orchestrator` **30 Dateien**, jeweils **Exit 0**; CRLF-bewusster Diff-Check Exit 0.

**Beleggrenze:** Externe Browser-, Zeit- und Speichergrenzen werden simuliert; keine produktiven Chataktionen und keine authentifizierte Live-Prüfung. Der unabhängige Task-5-Review und der Abschluss von Issue #10 stehen noch aus. Native NEW-/OBSERVE-Zielvorbereitung bleibt Task 6, vorübergehende Antwortkörper Task 7, vollständige Recovery-Politik Task 9 und die vollständige gemeinsame DE/EN-Oberfläche Task 11. Die neue Auswahl- und Stoppbedienung ergänzt nur die vorhandene Oberfläche.

### Ursprünglich reproduzierte Lücken und aktueller Behebungsstand

| Anforderung / öffentlicher Ablauf | Beobachtung auf der Baseline | Zuständige Tasks |
|---|---|---|
| `Runner.start` → `pause` → HUNG-Beobachtung → `tick` | Baseline: trotz Pause ein Reload. Task 5: **0 Reloads**, gezielte Reproduktion Exit 0 und permanente Regression | 5 / #10 behoben im Implementierungsstand; weitergehende Recovery 9 / #14 |
| Supervisor gestartet bei Revision 1; neuer Nutzerplan zurückgestellt; alte Antwort trifft ein | Baseline: alte Strategie ersetzt neue bei Revision 3. Task 5: **new-user-strategy bei Revision 2** bleibt erhalten, Exit 0 | 5 / #10 behoben im Implementierungsstand |
| Zwei reservierte Schritte; Pause; Neustart mit `onlyStep:first` | Baseline: beide versendet. Task 5: nur **first**, Exit 0 und permanente Regression | 5 / #10 behoben im Implementierungsstand |
| Abgeschlossene RESPONSE mit synthetischem `PRIVATE-SENTINEL` | Antwortkörper bleibt in `run.output` und `pipeline/export`; erwartet: nur technische Referenz dauerhaft | 3 / #8, 7 / #12; Folgepfade 9 / #14 und 10 / #15 |

Die vier Prüfungen verwendeten auf der Task-1-Baseline den vorhandenen Runner/Core mit synthetischen Daten und schlugen mit Exit 1 erwartungsgemäß fehl. Die drei Task-5-Prüfungen bestehen jetzt mit Exit 0 und sind zusätzlich in permanenten Regressionen abgedeckt; die Antwortkörper-Persistenzprüfung bleibt offen für Task 7 und wurde in Task 5 nicht erneut ausgeführt. Es handelt sich um Entwicklungsbelege, keine produktiven Chataktionen. Bestehende Zustellidentität, atomare Speicherung und Readback bleiben erhalten.

### Vision 1–20 gegen Bestand und Tests

**Vorhanden** bezeichnet den benannten belegten Teil, **teilweise** eine konkrete Funktionslücke, **offen** einen fehlenden Zielpfad. Die Status gelten für Codeabdeckung, nicht für Live-Kompatibilität. K1–K14 verweisen auf tatsächlich vorhandene Tests in der anschließenden Tabelle; ein bestandener Test deckt nur seine benannte Aussage ab.

| Vision | Stand / vorhandene Funktion | Bestandsbelege | Offene Zielanforderung | Tasks |
|---|---|---|---|---|
| 1 Projektvision | Teilweise: technischer Graph und Runner ohne eigene KI vorhanden | K1, K5; `pipeline.js` / `core.js` | Universelle Konfiguration und Entfernung aktiver fester Rollenpfade | 1–13 |
| 2 Zielgruppe | Teilweise: einfacher und komplexer Graph teilen den Kern; Budget optional | Task-3-Codebelege oben; K1, K9; `visual-workflow.jsx` | Einstieg ohne zwingende bestehende URL; eine editierbare Vorlage | 6, 10, 11 |
| 3 Systemarchitektur | Teilweise: `Core.apply`, atomarer Store und Browser-Driver vorhanden | K4, K12 | Vererbung und Adapter konsolidieren; Legacy-Rollenruntime entfernen | 2–9, 12 |
| 4 Grafisches Workflow-System | Teilweise: Sequenz, Parallelität, Joins, verschachtelte Gruppen-/Rootzyklen, Gruppenein-/ausgänge, Timing, Events, Layout/History | Task-3-/Task-4-Codebelege oben; K1, K2, K9 | Vollständige sichtbare Konfiguration und Teilstruktur-Portabilität | 10, 11 |
| 5 Chat-/Projektverwaltung | Teilweise: NEW-/EXISTING-Konfiguration, Bindungsmigration, kontrollierter Ersatzchat und serialisierte physische Ansprüche | Task-2-/Task-3-Codebelege oben; K6, K8 | Native Ziel-/Projektanlage und temporäre Bindung | 6, 9 |
| 6 Prompt-/Informationsübertragung | Teilweise: TEXT/TEMPLATE/REFERENCE/RESULT und RESPONSE-Pfad | K5, K14; `browser-runner.js` | Normaler Versand ohne Pflichtprotokoll; OBSERVE; letzte Antwort, vollständiger Verlauf/Datei; vorübergehende Inhalte | 2, 7, 10, 11 |
| 7 Ausführungslogik | Teilweise: Abhängigkeiten, Events, optionale Limits, kombinierbare Zyklen, verzögerte/geplante Starts, beobachtete Abschlüsse, persistierte Mehrfachauswahl und dauerhafter globaler Stopp | Task-3-/Task-4-/Task-5-Codebelege oben; K1, K2, K7 | Unabhängiger Task-5-Review; vollständige sichtbare Zeitsteuerung | 5, 11 |
| 8 Modell/Thinking/Chat-Einstellungen | Teilweise: gemeinsames Einstellungsschema und vorhandenes Modell-/Effort-Readback | Task-2-Codebelege oben; K3, K12 | Native temporäre Chats/Personalisierung und Zielanlage; reale Verfügbarkeit ungeprüft | 6, 11 |
| 9 Einstellungshierarchie | Vorhanden im Kern: ein feldweiser Resolver einschließlich false/zero, null-Vererbung, restriktiver Locks und wirksamer vererbter Verzögerung | Task-2-/Task-4-Codebelege oben; `preferences.js`, `pipeline.js` | Effektive Werte und neue Felder in der gemeinsamen Oberfläche bearbeiten | 11 |
| 10 Zustimmungsanfragen | Teilweise: MANUAL/ALLOW/DENY/DELEGATE, Delegatenprüfung und Übertragungsgrenzen konfigurierbar | Task-2-Codebelege oben; K11 | Native Anfrageidentität und tatsächliche Anfragebehandlung innerhalb vorhandener Befugnisse | 8, 11 |
| 11 Überwachung/Recovery | Teilweise: Neustartabgleich, Ticketidentität, begrenzter Reload/Handoff; aktuelle Steuerung vor jedem neuen Effekt und lesender Quittungsabgleich nach Stop | Task-5-Codebelege oben; K6, K7, K8 | Unabhängiger Task-5-Review; vererbte Recovery und konfigurierte Wiederaufnahme vollständig umsetzen | 5, 6, 9, 11 |
| 12 Automatische Kontextübergabe | Teilweise: Checkpoint-Referenz, Bootstrap und Ersatzbindung | K8 | Tatsächlich abgeschlossener Kontextexport, Zusammenfassungs-Hilfschat, Umgang mit Helfern/temporären Chats | 6, 7, 9 |
| 13 Speicherung/Datenhaltung | Teilweise: begrenzte technische Archive/Verbrauchsbelege mit Aggregaten; aktuelle Antwortkörper noch dauerhaft | Task-3-Codebelege oben; K4, K14; Reproduktion oben | Vorübergehende aktuelle Payloads, Migration alter Kopien und weitere Übergabe-/Exportpfade | 7, 9, 10 |
| 14 Wiederverwendbarkeit | Teilweise: gemeinsames JSON, Gruppenkopie und Backup | K2, K9 | Beliebige Teilstrukturen, Variablen-/ID-Umschreibung, sichtbare externe Referenzen und portable Layoutdaten | 2, 10, 11 |
| 15 Änderungen/Prüfung/Teilausführung | Teilweise: strukturierte Validierung ohne Mutation, preview/defer, ursprüngliche Vorschlagsrevision/Freigabe, Auswahlstart/-wiederholung und geschützte Terminänderungen | Task-2-/Task-4-/Task-5-Codebelege oben; K7, K13 | Unabhängiger Task-5-Review; native Laufzeitverfügbarkeit, vollständige Teilstruktur-Portabilität und Oberfläche | 5, 6, 10, 11 |
| 16 Benutzeroberfläche | Teilweise: React Flow/Dagre, Inspector, aktuelle Statusprojektion, Layout/History | K9, K10 | Gemeinsame vollständige Oberfläche, System-Theme, eine Vorlage; zusätzlich bestätigte DE/EN-Sprachwahl | 10, 11 |
| 17 Entwicklungsphilosophie | Vorhanden für diese Baseline: eigene Mechanismen, Quellen-/Lizenzvergleich und selektive Wiederverwendung | [Quellenmatrix](source-audit.md#quellenmatrix-für-die-verbleibenden-lücken), [Picker-Herkunft](picker-provenance.md) | Bei weiteren Übernahmen konkrete Teile prüfen; keine neue Laufzeitabhängigkeit begründet | 1, 6, 7, 11, 12 |
| 18 Altcode-Bereinigung | Offen: feste Rollenruntime, separates YOLO-Produkt und doppelte UI erreichbar | `core.js`, `ui.js`, Root-Manifest und CI | Nach Ersatz-/Migrationsnachweis entfernen; gemeinsame Helper und Lizenzen erhalten | 12 |
| 19 Qualitätssicherung | Teilweise: Task 3 nach unabhängigem Review 504/504, Task 4 nach zwei Review-Korrekturrunden 535/535; korrigierter Task-5-Implementierungsstand 565/565 vor unabhängigem Review | K1–K14 und aktuelle Befehle oben | Unabhängiger Task-5-Review, weitere Mechanismen/Wechselwirkungen und Gesamtbranch prüfen; Code- und Live-Nachweise trennen | 1–13 |
| 20 Dokumentation/Handbuch | Teilweise: Herkunft, Workflow-/Installationsdokumente und historische Kriterien vorhanden | Bestehende Docs und JSON-Nachweise | Vollständiges aktuelles Handbuch, Schema und Architekturbeschreibung | 1, 13 |

### Benannte vorhandene Testbelege

Alle folgenden Tests gehörten zum historischen Task-1-Baselinelauf mit 428 Tests; aktuelle Task-Nachweise stehen oben. Die vollständigen historischen Referenzen pro T-ID bleiben im [unveränderten JSON-Katalog](universal-acceptance.json); vorhandene Referenzen werden nicht in einen zweiten Testkatalog kopiert.

| Schlüssel | Testdatei und tatsächlicher Testname | Beleggrenze |
|---|---|---|
| K1 | `tests/orchestrator-pipeline.test.js` — `one graph supports sequential, parallel and event-driven work without a project or Space` | Vorhandene Graphausführung, keine neuen Zeit-/Chatfunktionen |
| K2 | `tests/workflow-studio-pipeline.test.js` — `nested group cycles restart scoped group work across backup restore and publish only final output to outside steps` | Begrenzte Gruppenzyklen; keine unbegrenzte Dauerausführung |
| K3 | `tests/orchestrator-preferences.test.js` — `preference specificity is per setting and locked user values override task suggestions` | Modell-/Effortfelder; keine vollständige neue Einstellungshierarchie |
| K4 | `tests/orchestrator-store.test.js` — `two tabs share one reservation and a reopened tab observes it` | Atomare Reservierung; keine Aussage über Minimierung fachlicher Inhalte |
| K5 | `tests/studio-browser-runner.test.js` — `browser runner sends parallel work once and starts a result-fed join only after its chosen inputs` | Synthetischer Driver; keine native Live-Zustellung |
| K6 | `tests/studio-browser-runner.test.js` — `a service worker restart reconciles a sent turn and never retries an ambiguous send` | Rekonstruierter Runner; kein realer Browserneustart |
| K7 | `tests/studio-runner-races.test.js` — `pause revokes a pending preparation before the serialized tick sends and resume reuses its reservation` | Senden nach Prepare; deckt reproduzierten Reload nach Pause nicht ab |
| K8 | `tests/studio-browser-runner.test.js` — `context handoff spends a bootstrap reservation and resumes the same step only after binding the replacement` | Binding-/Bootstrapvertrag; kein vollständiger Verlaufs-/Hilfschatnachweis |
| K9 | `tests/visual-workflow-model.test.mjs` — `group copies retain nested members, internal inputs and scoped repeat conditions` | Vorhandene Kopierfelder; fehlende Platzhalter-Umschreibung gesondert ergänzen |
| K10 | `tests/visual-workflow-model.test.mjs` — `only fresh observed activity is live; stale, future and missing observations stay explicit` | Statusprojektion; keine authentifizierte Beobachtung |
| K11 | `tests/workflow-studio-invariants.test.js` — `an AI plan cannot remove or downgrade an existing human approval step` | Konfigurierte Ergebnisfreigabe; keine native Anfrageentscheidung |
| K12 | `tests/studio-browser-worker.test.js` — `VM packaged worker imports its real dependencies and dispatches through the bound document` | Echte Modulverdrahtung mit simuliertem Chrome/Seiten-Driver |
| K13 | `tests/orchestrator-acceptance.test.js` — `T024 T047 a running plan can retain its evidence while adding, removing, and replacing idle agents` | Direkte Core-Änderung; keine alte Supervisorantwort im Runner |
| K14 | `tests/studio-browser-runner.test.js` — `plain response text remains usable by a following prompt without relying on cross-chat link access` | Bisherige Weitergabe besteht, aber dauerhafte Textkopie widerspricht der erweiterten Datenminimierung |

### Überholte Annahmen und noch fehlende Kriterien

Pflichtbudgets und die 32er-Grenze werden durch optionale Limits und ausdrücklich unbegrenzte Schleifen ersetzt (Tasks 2/3). Die ausschließliche Bindung an bestehende dauerhafte URLs weicht konfigurierten NEW-/Projekt-/temporären Zielen (Tasks 2/6). Eine bloße normale Antwortweitergabe benötigt kein RESULT-Protokoll (Task 7). Feste R00/R07-/Supervisorrollen, Space-Pflicht und ein bestimmter Privatpilot sind keine universellen Produktvorgaben (Task 12). Identität, Zustellschutz, Nutzerentwürfe, Plattformgrenzen und verpflichtende persönliche Freigaben bleiben erhalten.

Die alten 172 Kriterien erfassen nicht alle neuen Anforderungen. Task 13 ergänzt konkrete aktuelle Kriterien für: NEW vs. EXISTING; OBSERVE mit aktueller/nächster Antwort; normale Quellenweitergabe ohne Pflichtprotokoll; vollständige Verlaufs-/Dateiquellen; temporäre Identität und native Personalisierung; optionale Limits und bewusste unbegrenzte Wiederholungen; Root-/Gruppenzeitbedingungen; Mehrfachauswahl und gemeinsamen Chatbesitz; vier native Zustimmungsmodi; Hilfschat-Zusammenfassung und -Verbleib; vorübergehende Inhalte samt Migration; System-Theme; DE/EN-Sprachwahl; Teilstruktur-Portabilität. Die zusätzlich bestätigte Vorgabe eines einzigen Studio-Produkts umfasst auch Root-Metadaten, CI und Release in Task 12. B1–B20 einschließlich der B14/B15-Präzisierungen bleiben im bestehenden Plan zugeordnet; B21 wurde nicht aufgenommen, B22 ist keine zusätzliche starre Vorgabe.

## Historische Einzelabnahme 0.3.1 vom 09.12.2026

Das [zentrale Prüfprotokoll](universal-acceptance.json) enthält unverändert alle **172 Anforderungen** mit Soll, beobachtetem Teilstand, notwendigen Prüfebenen, Status und konkreten Referenzen. Stand dieser Prüfung: **9. Dezember 2026**.

| Ergebnis | Anzahl |
|---|---:|
| PASS | 92 |
| PARTIAL | 60 |
| BLOCKED | 20 |
| FAIL | 0 |
| NOT TESTED | 0 |

**Die damalige Gesamtabnahme blieb offen.** Der damalige vollständige Node-Reporter enthält 428 bestandene Tests ohne Fehler. Node- und VM-Tests sind kein Browser-, Installations-, ChatGPT-/Space- oder Live-Nachweis. Die damalige Prüfung übernahm keine aktiven Browser- oder nativen Belege aus älteren Paketen.

Der automatische Browserpfad ist im Quellcode und in Node-/VM-Integration angebunden. Er prüft Ticket, Chat, Dokument, Budget und Präferenzen und führt begrenzte Zustell-, Beobachtungs- und Handoff-Schritte aus. Tatsächliche Kompatibilität mit der aktuellen ChatGPT-Oberfläche und fachliche Wiederaufnahme sind weiterhin zu prüfen. Aus einem fehlenden Browsernachweis wird weder eine grundsätzlich fehlende Funktion noch ein allgemeines Plattformverbot abgeleitet.

### Historische Prüfebenen und Reproduktion

Die [zentrale Prüfpolicy](../../scripts/orchestrator-acceptance-policy.json) legt Mindestebenen und passende Referenzen fest. Kein Mindestniveau wurde abgesenkt. Jeder aktive Node-Nachweis nennt die genaue Datei und den bestandenen Testnamen. Die neuen `studio-browser-*.test.js` und `studio-runner-races.test.js` laufen unter Node beziehungsweise in einer VM; sie erhalten ausschließlich UNIT- oder INTEGRATION-Zuordnung.

1. `npm run deps:studio` installiert die gepinnten Build-Abhängigkeiten; `npm run package:orchestrator` baut den Erweiterungsordner. `py -3.12 -B scripts/archive-orchestrator.py` erstellt das ZIP und seinen SHA-256-Nachweis.
2. `node --test --test-reporter=./scripts/orchestrator-test-reporter.mjs` erzeugt genaue Node-Testreferenzen. Der finale Release-Lauf muss nach den letzten Änderungen wiederholt werden.
3. Browserprüfungen benötigen einen tatsächlich ausführbaren isolierten Browser und das endgültige Archiv. `scripts/test-orchestrator-browser.ps1` ist der vorhandene Einstieg; dessen bloße Existenz zählt nicht als bestandener Lauf.
4. `npm run gate:orchestrator -- --report` stellt belegte und offene Zeilen dar. Fehlende Browserproof-Dateien ergeben explizite Blocker und keine Installations-/Fixture-Gutschrift. Eine vorhandene veraltete Proof-Datei bleibt ungültig. Die strenge Freigabe benötigt 172 belegte PASS.

`release.sha256` bindet das Prüfprotokoll an das finale Archiv; die Prüfsumme allein ist kein Installationsnachweis. Browser- und Live-Belege müssen zu genau diesem Archiv gehören. Historische Pilotdokumente bleiben separat nachvollziehbar und gelten nicht als Nachweis für 0.3.1.


### Zuordnung aller historischen Kriterien T001–T172

Jede alte ID erscheint genau einmal. **Historischer Status bleibt unverändert** und ist keine aktuelle Bewertung der erweiterten Anforderung. Die jeweiligen Solltexte, beobachteten Ergebnisse und konkreten damaligen Test-/Quellreferenzen stehen weiterhin unter derselben ID in `universal-acceptance.json`. Die folgende Zuordnung ersetzt dessen Nachweise nicht und verändert keine Gate-Policy.

**Beibehalten:** nützliche Anforderung weiter prüfen. **Präzisieren:** nützliche Invariante erhalten, überholte oder zu enge Semantik an die Vision anpassen. **Szenario:** optional konfigurierter Anwendungsfall oder Live-Demonstration, keine verpflichtende fachliche Produktlogik. Eine Szenariozuordnung hebt keine allgemeinen Rechte-, Identitäts-, Daten- oder Qualitätsanforderungen auf.

| ID / historische Anforderung | Historischer Status | Umgang | Vision | Tasks | Aktueller Abgleich / Restarbeit |
|---|---|---|---|---|---|
| T001 — Wiederverwendung | PARTIAL | Beibehalten | 17,19 | 1,12,13 | Bestehende Regressionstests erneut ausführen; optionale Browserkompatibilität gesondert berichten. |
| T002 — Schlanke Extension | PASS | Präzisieren | 3,13,17 | 7,12,13 | Technische Infrastruktur vorhanden; dauerhafte Antwortkopien und festen Legacy-Rollenpfad entfernen. |
| T003 — Space-Datenquelle | BLOCKED | Szenario | 3,13 | 7,9,13 | Space-Zugriff und Checkpoint-Schreiben sind optional konfigurierte Chatfähigkeiten, keine Pflicht zu privater API-Integration. |
| T004 — Keine redundante Speicherung | PASS | Präzisieren | 13 | 3,7,9,10 | Dauerhafte RESPONSE-Inhalte in Zustand und Backup reproduziert; alter begrenzter Zustandstest reicht nicht. |
| T005 — Fachliche Intelligenz | BLOCKED | Szenario | 3 | 7,13 | Fachliche Schlussfolgerungen bleiben bei ChatGPT; Code belegt transparente Übertragung, keine fachliche Modellqualität. |
| T006 — Generischer Code | PASS | Beibehalten | 1,2,3,4 | 2,3,11,12,13 | Generische Pipeline unterstützt freie Agenten-IDs; aktiven festen Rollenpfad vor vollständiger Universalitätsaussage entfernen. |
| T007 — Steuerungsmodi | PARTIAL | Präzisieren | 3,4,7,14 | 2,3,5,10,11,13 | Gemeinsame manuelle, konfigurierte und dynamische Planmechanismen erhalten; kein vorgeschriebener Supervisor oder fachlicher Antwortvertrag. |
| T008 — Minimalität | PASS | Beibehalten | 3,17 | 1,12 | Vorhandene Graph-Abhängigkeiten dienen konkreten Editorfunktionen; gemeinsame vorhandene Mechanismen bevorzugen. |
| T009 — Zustellung versus Abschluss | PASS | Präzisieren | 6,7 | 3,7,8 | Zustellung und Abschluss unterscheiden; eine abgeschlossene normale Antwort genügt ohne stärker konfigurierten Vertrag. |
| T010 — Überlappende Aufträge | PASS | Präzisieren | 5,7 | 3,5,6 | Aktive physische Chatbelegung exklusiv halten und gleichzeitig gemeinsame Konfiguration über Workflows zulassen. |
| T011 — Veralteter Checkpoint | PASS | Beibehalten | 5,7,11,12 | 5,6,9,13 | Ticket-, Generations-, Checkpoint- und Zustellidentität bei unklaren Ergebnissen bleiben erforderlich. |
| T012 — Eindeutige Identitäten | PASS | Beibehalten | 5,7,11,12 | 5,6,9,13 | Ticket-, Generations-, Checkpoint- und Zustellidentität bei unklaren Ergebnissen bleiben erforderlich. |
| T013 — Doppelreservierung | PARTIAL | Präzisieren | 5,7 | 3,5,6 | Aktive physische Chatbelegung exklusiv halten und gleichzeitig gemeinsame Konfiguration über Workflows zulassen. |
| T014 — Unklare Zustellung | PASS | Beibehalten | 5,7,11,12 | 5,6,9,13 | Ticket-, Generations-, Checkpoint- und Zustellidentität bei unklaren Ergebnissen bleiben erforderlich. |
| T015 — Veraltete Anweisung | PASS | Präzisieren | 7,15 | 2,5,10,11,13 | Core-Revisionsprüfung und Rückstellung vorhanden; reproduziertes Überschreiben durch alten Supervisor verlangt Bindung an die Ursprungsrevision. |
| T016 — Konkurrierende Ausführung | PASS | Präzisieren | 5,7 | 3,5,6 | Aktive physische Chatbelegung exklusiv halten und gleichzeitig gemeinsame Konfiguration über Workflows zulassen. |
| T017 — Fehlerzustände | PASS | Beibehalten | 7,11 | 3,5,6,9,11 | Getrennte Blocker und unabhängige Ausführung erhalten; keine eigene fachliche Strategie und keine Umgehung von Plattformlimits. |
| T018 — Bekannte Regressionen | PASS | Beibehalten | 5,7,11,12 | 5,6,9,13 | Ticket-, Generations-, Checkpoint- und Zustellidentität bei unklaren Ergebnissen bleiben erforderlich. |
| T019 — Beliebige Projekte | PASS | Beibehalten | 1,2,3,4 | 2,3,11,12,13 | Generische Pipeline unterstützt freie Agenten-IDs; aktiven festen Rollenpfad vor vollständiger Universalitätsaussage entfernen. |
| T020 — Normale Einzelchats | PASS | Beibehalten | 1,2,3,4 | 2,3,11,12,13 | Generische Pipeline unterstützt freie Agenten-IDs; aktiven festen Rollenpfad vor vollständiger Universalitätsaussage entfernen. |
| T021 — Freie Agentennamen | PASS | Beibehalten | 1,2,3,4 | 2,3,11,12,13 | Generische Pipeline unterstützt freie Agenten-IDs; aktiven festen Rollenpfad vor vollständiger Universalitätsaussage entfernen. |
| T022 — Rollen und Berechtigungen | PASS | Beibehalten | 1,2,3,4 | 2,3,11,12,13 | Generische Pipeline unterstützt freie Agenten-IDs; aktiven festen Rollenpfad vor vollständiger Universalitätsaussage entfernen. |
| T023 — Variable Agentenzahl | PASS | Beibehalten | 1,2,3,4 | 2,3,11,12,13 | Generische Pipeline unterstützt freie Agenten-IDs; aktiven festen Rollenpfad vor vollständiger Universalitätsaussage entfernen. |
| T024 — Dynamische Teamänderung | PASS | Beibehalten | 4,5,15 | 2,5,10,11 | Sichere Änderungen inaktiver Chats und Pause/Rückstellung betroffener Läufe vorhanden; Belege und Identitäten erhalten. |
| T025 — Betrieb ohne Space | PARTIAL | Beibehalten | 3,6,7 | 3,7,13 | Normale Kette ohne Space/Supervisor über dieselbe Engine ermöglichen; Code- und Live-Belege trennen. |
| T026 — Wiederverwendung vorhandener Chats | PASS | Präzisieren | 5,14 | 2,6,10 | Bestehende Referenzen erhalten; NEW erlaubt ausdrücklich native Anlage, wiederverwendbare Vorlagen lassen private Bindungen standardmäßig weg. |
| T027 — Projektisolation | PASS | Präzisieren | 5,7 | 3,5,6 | Aktive physische Chatbelegung exklusiv halten und gleichzeitig gemeinsame Konfiguration über Workflows zulassen. |
| T028 — Sequenzielle Ausführung | PASS | Beibehalten | 4,7 | 3,4,10,13 | Vorhandene Abhängigkeits-/Ergebnisauswertung weiterverwenden; Gruppenein-/ausgänge, Schleifen und Zeitbedingungen ergänzen. |
| T029 — Parallele Ausführung | PASS | Beibehalten | 4,7 | 3,4,10,13 | Vorhandene Abhängigkeits-/Ergebnisauswertung weiterverwenden; Gruppenein-/ausgänge, Schleifen und Zeitbedingungen ergänzen. |
| T030 — Hybride Ausführung | PASS | Beibehalten | 4,7 | 3,4,10,13 | Vorhandene Abhängigkeits-/Ergebnisauswertung weiterverwenden; Gruppenein-/ausgänge, Schleifen und Zeitbedingungen ergänzen. |
| T031 — Individuelle Abhängigkeiten | PASS | Beibehalten | 4,7 | 3,4,10,13 | Vorhandene Abhängigkeits-/Ergebnisauswertung weiterverwenden; Gruppenein-/ausgänge, Schleifen und Zeitbedingungen ergänzen. |
| T032 — Zusammenführung | PASS | Beibehalten | 4,7 | 3,4,10,13 | Vorhandene Abhängigkeits-/Ergebnisauswertung weiterverwenden; Gruppenein-/ausgänge, Schleifen und Zeitbedingungen ergänzen. |
| T033 — Bedingte Verzweigung | PASS | Beibehalten | 4,7 | 3,4,10,13 | Vorhandene Abhängigkeits-/Ergebnisauswertung weiterverwenden; Gruppenein-/ausgänge, Schleifen und Zeitbedingungen ergänzen. |
| T034 — Begrenzte Wiederholungen | PASS | Präzisieren | 4,7 | 3,9 | Bewusste endliche/unbegrenzte Schleifen und optionale Budgets ersetzen allgemeine Endlichkeitszwänge; technische Retries bleiben begrenzt. |
| T035 — Ereignisgesteuerte Aktivierung | PASS | Beibehalten | 4,7 | 3,4,8 | Bereichsgebundene Ereignisse und Voraussetzungen erhalten; beobachtete Antworten, Gruppen und Zeitstempel ergänzen. |
| T036 — Wartebedingungen | PASS | Beibehalten | 4,7 | 3,4,8 | Bereichsgebundene Ereignisse und Voraussetzungen erhalten; beobachtete Antworten, Gruppen und Zeitstempel ergänzen. |
| T037 — Individuelle Abschlusskriterien | PASS | Präzisieren | 6,7 | 3,7,8 | Zustellung und Abschluss unterscheiden; eine abgeschlossene normale Antwort genügt ohne stärker konfigurierten Vertrag. |
| T038 — Fehlerisolierung | PASS | Beibehalten | 7,11 | 3,5,6,9,11 | Getrennte Blocker und unabhängige Ausführung erhalten; keine eigene fachliche Strategie und keine Umgehung von Plattformlimits. |
| T039 — Ressourcensperren | PASS | Präzisieren | 5,7 | 3,5,6 | Aktive physische Chatbelegung exklusiv halten und gleichzeitig gemeinsame Konfiguration über Workflows zulassen. |
| T040 — Ungültige Abhängigkeiten | PASS | Präzisieren | 4,7,15 | 2,3 | Ungültige Abhängigkeiten und unbeabsichtigte Zyklen abweisen; ausdrückliche unbegrenzte Wiederholung und fehlendes optionales Budget erlauben. |
| T041 — Manueller Modus | PASS | Präzisieren | 3,4,7,14 | 2,3,5,10,11,13 | Gemeinsame manuelle, konfigurierte und dynamische Planmechanismen erhalten; kein vorgeschriebener Supervisor oder fachlicher Antwortvertrag. |
| T042 — KI-gesteuerter Modus | PARTIAL | Präzisieren | 3,4,7,14 | 2,3,5,10,11,13 | Gemeinsame manuelle, konfigurierte und dynamische Planmechanismen erhalten; kein vorgeschriebener Supervisor oder fachlicher Antwortvertrag. |
| T043 — Hybridmodus | PARTIAL | Präzisieren | 3,4,7,14 | 2,3,5,10,11,13 | Gemeinsame manuelle, konfigurierte und dynamische Planmechanismen erhalten; kein vorgeschriebener Supervisor oder fachlicher Antwortvertrag. |
| T044 — Individuelle Gruppensteuerung | PASS | Präzisieren | 3,4,7,14 | 2,3,5,10,11,13 | Gemeinsame manuelle, konfigurierte und dynamische Planmechanismen erhalten; kein vorgeschriebener Supervisor oder fachlicher Antwortvertrag. |
| T045 — KI-Planübernahme | PARTIAL | Präzisieren | 3,4,7,14 | 2,3,5,10,11,13 | Gemeinsame manuelle, konfigurierte und dynamische Planmechanismen erhalten; kein vorgeschriebener Supervisor oder fachlicher Antwortvertrag. |
| T046 — Validierung | PASS | Präzisieren | 9,10,14,15 | 2,5,8,10 | Ein Validator unterscheidet echte Fehler von geplanten NEW-Aktionen und bewahrt Berechtigungsgrenzen. |
| T047 — Dynamischer Planwechsel | PASS | Präzisieren | 7,15 | 2,5,10,11,13 | Core-Revisionsprüfung und Rückstellung vorhanden; reproduziertes Überschreiben durch alten Supervisor verlangt Bindung an die Ursprungsrevision. |
| T048 — Mechanische Koordination | PASS | Präzisieren | 3,4,7,14 | 2,3,5,10,11,13 | Gemeinsame manuelle, konfigurierte und dynamische Planmechanismen erhalten; kein vorgeschriebener Supervisor oder fachlicher Antwortvertrag. |
| T049 — Feste und dynamische Prompts | PARTIAL | Präzisieren | 6 | 7,10,11 | TEXT/TEMPLATE/RESULT vorhanden; normale letzte Antwort, Verlauf/Datei und vorübergehende Akquisition ergänzen. |
| T050 — Neue Nutzeranweisung | PARTIAL | Präzisieren | 7,15 | 2,5,10,11,13 | Core-Revisionsprüfung und Rückstellung vorhanden; reproduziertes Überschreiben durch alten Supervisor verlangt Bindung an die Ursprungsrevision. |
| T051 — Fachliche Interpretation | BLOCKED | Szenario | 3 | 7,13 | Fachliche Schlussfolgerungen bleiben bei ChatGPT; Code belegt transparente Übertragung, keine fachliche Modellqualität. |
| T052 — Space-Aktualisierung | BLOCKED | Szenario | 3,13 | 7,9,13 | Space-Zugriff und Checkpoint-Schreiben sind optional konfigurierte Chatfähigkeiten, keine Pflicht zu privater API-Integration. |
| T053 — Technische Planänderung | PASS | Präzisieren | 7,15 | 2,5,10,11,13 | Core-Revisionsprüfung und Rückstellung vorhanden; reproduziertes Überschreiben durch alten Supervisor verlangt Bindung an die Ursprungsrevision. |
| T054 — Änderungsvorschau | PARTIAL | Präzisieren | 7,15 | 2,5,10,11,13 | Core-Revisionsprüfung und Rückstellung vorhanden; reproduziertes Überschreiben durch alten Supervisor verlangt Bindung an die Ursprungsrevision. |
| T055 — Kontrollierter Übergang | PASS | Präzisieren | 7,15 | 2,5,10,11,13 | Core-Revisionsprüfung und Rückstellung vorhanden; reproduziertes Überschreiben durch alten Supervisor verlangt Bindung an die Ursprungsrevision. |
| T056 — Versionsprüfung | PASS | Präzisieren | 7,15 | 2,5,10,11,13 | Core-Revisionsprüfung und Rückstellung vorhanden; reproduziertes Überschreiben durch alten Supervisor verlangt Bindung an die Ursprungsrevision. |
| T057 — Vorrang von Nutzerregeln | PARTIAL | Präzisieren | 7,15 | 2,5,10,11,13 | Core-Revisionsprüfung und Rückstellung vorhanden; reproduziertes Überschreiben durch alten Supervisor verlangt Bindung an die Ursprungsrevision. |
| T058 — Rückstellung | PASS | Präzisieren | 7,15 | 2,5,10,11,13 | Core-Revisionsprüfung und Rückstellung vorhanden; reproduziertes Überschreiben durch alten Supervisor verlangt Bindung an die Ursprungsrevision. |
| T059 — Unterstützte Live-Zustellung | PARTIAL | Beibehalten | 3,6,7,11 | 5,6,7,13 | Einen exakten Zustell-/Readbackpfad, manuelle Entwurfsprüfung und ehrliche Abschlussbeobachtung erhalten. |
| T060 — Gemeinsamer Zustellkern | PASS | Beibehalten | 3,6,7,11 | 5,6,7,13 | Einen exakten Zustell-/Readbackpfad, manuelle Entwurfsprüfung und ehrliche Abschlussbeobachtung erhalten. |
| T061 — Manueller Fallback | BLOCKED | Beibehalten | 3,6,7,11 | 5,6,7,13 | Einen exakten Zustell-/Readbackpfad, manuelle Entwurfsprüfung und ehrliche Abschlussbeobachtung erhalten. |
| T062 — Batch-Ausführung | PASS | Beibehalten | 3,6,7,11 | 5,6,7,13 | Einen exakten Zustell-/Readbackpfad, manuelle Entwurfsprüfung und ehrliche Abschlussbeobachtung erhalten. |
| T063 — Tatsächliches Antwortende | PARTIAL | Beibehalten | 3,6,7,11 | 5,6,7,13 | Einen exakten Zustell-/Readbackpfad, manuelle Entwurfsprüfung und ehrliche Abschlussbeobachtung erhalten. |
| T064 — Leerlauf | PASS | Beibehalten | 7,11 | 3,5,6,9,11 | Getrennte Blocker und unabhängige Ausführung erhalten; keine eigene fachliche Strategie und keine Umgehung von Plattformlimits. |
| T065 — Abbruchbedingungen | PASS | Präzisieren | 4,7 | 3,9 | Bewusste endliche/unbegrenzte Schleifen und optionale Budgets ersetzen allgemeine Endlichkeitszwänge; technische Retries bleiben begrenzt. |
| T066 — Konkurrierende Sender | PARTIAL | Präzisieren | 5,7 | 3,5,6 | Aktive physische Chatbelegung exklusiv halten und gleichzeitig gemeinsame Konfiguration über Workflows zulassen. |
| T067 — Benutzereingaben | PARTIAL | Beibehalten | 3,6,7,11 | 5,6,7,13 | Einen exakten Zustell-/Readbackpfad, manuelle Entwurfsprüfung und ehrliche Abschlussbeobachtung erhalten. |
| T068 — Plattformgrenzen | PASS | Beibehalten | 7,11 | 3,5,6,9,11 | Getrennte Blocker und unabhängige Ausführung erhalten; keine eigene fachliche Strategie und keine Umgehung von Plattformlimits. |
| T069 — Checkpoints | BLOCKED | Szenario | 3,13 | 7,9,13 | Space-Zugriff und Checkpoint-Schreiben sind optional konfigurierte Chatfähigkeiten, keine Pflicht zu privater API-Integration. |
| T070 — Kontextübergabe | PASS | Präzisieren | 5,11,12 | 6,7,9,13 | Kontrollierte Bindung, Generation und Position erhalten; tatsächlichen Kontext-/Hilfschatpfad und native Zielwahl ergänzen. |
| T071 — Kompakter Handoff | PASS | Präzisieren | 12,13 | 7,9 | Kompakte Checkpoint-Referenz bleibt nützlich, ersetzt aber nicht die in der Vision geforderte Übergabe des verfügbaren Verlaufs. |
| T072 — Gleiches Projekt | PARTIAL | Präzisieren | 5,11,12 | 6,7,9,13 | Kontrollierte Bindung, Generation und Position erhalten; tatsächlichen Kontext-/Hilfschatpfad und native Zielwahl ergänzen. |
| T073 — Alte Generation | PASS | Präzisieren | 5,11,12 | 6,7,9,13 | Kontrollierte Bindung, Generation und Position erhalten; tatsächlichen Kontext-/Hilfschatpfad und native Zielwahl ergänzen. |
| T074 — Pipeline-Position | PASS | Präzisieren | 5,11,12 | 6,7,9,13 | Kontrollierte Bindung, Generation und Position erhalten; tatsächlichen Kontext-/Hilfschatpfad und native Zielwahl ergänzen. |
| T075 — Erhaltene Freigaben | PASS | Präzisieren | 5,11,12 | 6,7,9,13 | Kontrollierte Bindung, Generation und Position erhalten; tatsächlichen Kontext-/Hilfschatpfad und native Zielwahl ergänzen. |
| T076 — Automatischer Chatwechsel | PARTIAL | Präzisieren | 5,11,12 | 6,7,9,13 | Kontrollierte Bindung, Generation und Position erhalten; tatsächlichen Kontext-/Hilfschatpfad und native Zielwahl ergänzen. |
| T077 — Neustart | PARTIAL | Präzisieren | 7,11 | 4,5,6,9,13 | Unklare Zustellung weiterhin abgleichen; konfigurierte Wiederaufnahme, Zeitplanstatus und verlorene temporäre Bindung behandeln. |
| T078 — KI-Projektplanung | PARTIAL | Szenario | 1,3,4 | 13 | Fachliche Planung, Worker, Reviewer und Pilot sind Nutzerkonfiguration, keine vorgeschriebene Produkt-Agentenhierarchie. |
| T079 — Eigenständiger Worker | BLOCKED | Szenario | 1,3,4 | 13 | Fachliche Planung, Worker, Reviewer und Pilot sind Nutzerkonfiguration, keine vorgeschriebene Produkt-Agentenhierarchie. |
| T080 — Supervisor-Entlastung | PASS | Präzisieren | 3,4,7 | 3,5,13 | Mechanische Übergänge und optionale Zweige erhalten; feste Rollennamen oder Pflicht-Supervisor entfernen. |
| T081 — Dynamischer Folgeauftrag | BLOCKED | Szenario | 1,3,4 | 13 | Fachliche Planung, Worker, Reviewer und Pilot sind Nutzerkonfiguration, keine vorgeschriebene Produkt-Agentenhierarchie. |
| T082 — Delta-Verarbeitung | BLOCKED | Szenario | 1,3,4 | 13 | Fachliche Planung, Worker, Reviewer und Pilot sind Nutzerkonfiguration, keine vorgeschriebene Produkt-Agentenhierarchie. |
| T083 — Unabhängige Qualitätsprüfung | PARTIAL | Szenario | 3,7,10 | 8,13 | Fachliche Qualitätsprüfung liegt in konfigurierten Chats; ausdrücklich konfigurierte Freigabegates bleiben technisch verbindlich. |
| T084 — Dynamische Arbeitsmodi | PARTIAL | Szenario | 1,3,4 | 13 | Fachliche Planung, Worker, Reviewer und Pilot sind Nutzerkonfiguration, keine vorgeschriebene Produkt-Agentenhierarchie. |
| T085 — Stagnation | PARTIAL | Szenario | 1,3,4 | 13 | Fachliche Planung, Worker, Reviewer und Pilot sind Nutzerkonfiguration, keine vorgeschriebene Produkt-Agentenhierarchie. |
| T086 — Supervisor-Review | BLOCKED | Szenario | 1,3,4 | 13 | Fachliche Planung, Worker, Reviewer und Pilot sind Nutzerkonfiguration, keine vorgeschriebene Produkt-Agentenhierarchie. |
| T087 — Bedarfsorientierter Reviewer | PASS | Präzisieren | 3,4,7 | 3,5,13 | Mechanische Übergänge und optionale Zweige erhalten; feste Rollennamen oder Pflicht-Supervisor entfernen. |
| T088 — Keine endlose Hierarchie | PARTIAL | Szenario | 1,3,4 | 13 | Fachliche Planung, Worker, Reviewer und Pilot sind Nutzerkonfiguration, keine vorgeschriebene Produkt-Agentenhierarchie. |
| T089 — Fachlicher Projektabschluss | PARTIAL | Szenario | 1,3,4 | 13 | Fachliche Planung, Worker, Reviewer und Pilot sind Nutzerkonfiguration, keine vorgeschriebene Produkt-Agentenhierarchie. |
| T090 — Control Center | BLOCKED | Präzisieren | 7,15,16 | 5,10,11,13 | Gemeinsamer Canvas mit aktuellen beobachteten Zuständen, Steuerung, Ausführungsumfang und verständlichen Blockern. |
| T091 — Nachvollziehbare Zustände | BLOCKED | Präzisieren | 7,15,16 | 5,10,11,13 | Gemeinsamer Canvas mit aktuellen beobachteten Zuständen, Steuerung, Ausführungsumfang und verständlichen Blockern. |
| T092 — Steuerungsgranularität | PARTIAL | Präzisieren | 7,15,16 | 5,10,11,13 | Gemeinsamer Canvas mit aktuellen beobachteten Zuständen, Steuerung, Ausführungsumfang und verständlichen Blockern. |
| T093 — Dynamisches Arbeitsbudget | PASS | Präzisieren | 7,9 | 2,3 | Abrechnung vorhandener numerischer Budgets erhalten; neue Budgets gemäß Schema optional oder ausdrücklich unbegrenzt. |
| T094 — Ressourcen und Präferenzen | PARTIAL | Präzisieren | 7,15,16 | 5,10,11,13 | Gemeinsamer Canvas mit aktuellen beobachteten Zuständen, Steuerung, Ausführungsumfang und verständlichen Blockern. |
| T095 — Benutzeraktionen | PARTIAL | Präzisieren | 7,15,16 | 5,10,11,13 | Gemeinsamer Canvas mit aktuellen beobachteten Zuständen, Steuerung, Ausführungsumfang und verständlichen Blockern. |
| T096 — Sicherung und Wiederherstellung | PASS | Präzisieren | 13,14,15 | 2,7,10,13 | Persönliches technisches Backup von wiederverwendbarer Konfiguration trennen; Ergebnisinhalte entfernen und kopierte Teilstrukturen korrekt umschreiben. |
| T097 — Wiederverwendbare Vorlagen | BLOCKED | Präzisieren | 13,14,15 | 2,7,10,13 | Persönliches technisches Backup von wiederverwendbarer Konfiguration trennen; Ergebnisinhalte entfernen und kopierte Teilstrukturen korrekt umschreiben. |
| T098 — Effizienzkennzahlen | PASS | Beibehalten | 7,13 | 3,9,11 | Metriken aus bestätigten Ereignissen ableiten und nach Begrenzung historischer Daten korrekt erhalten. |
| T099 — Kontrollierte Weiterentwicklung | PARTIAL | Szenario | 1,3,4 | 13 | Fachliche Planung, Worker, Reviewer und Pilot sind Nutzerkonfiguration, keine vorgeschriebene Produkt-Agentenhierarchie. |
| T100 — Reproduzierbares Release | PARTIAL | Präzisieren | 18,19,20 | 1,12,13 | Aktuelle Paket-, Migrations- und Codeprüfungen reproduzieren; Installation/Live-Kompatibilität benötigen eigene reale Belege. |
| T101 — Vorhandene Implementierung | PASS | Beibehalten | 8,17 | 1,6,7,12 | Quellen/Lizenzen erhalten und tatsächlich nutzbare native Picker-, Export- und Zielmechanismen vergleichen. |
| T102 — Wiederverwendung | PASS | Beibehalten | 8,17 | 1,6,7,12 | Quellen/Lizenzen erhalten und tatsächlich nutzbare native Picker-, Export- und Zielmechanismen vergleichen. |
| T103 — Individuelle Chatpräferenzen | PASS | Präzisieren | 8,9 | 2,6,11 | Model-/Effort-Vererbung feldweise auf genehmigte Einstellungen erweitern; false, null gemäß Feldsemantik, 0 und Sperren erhalten. |
| T104 — Einstellungsebenen | PASS | Präzisieren | 8,9 | 2,6,11 | Model-/Effort-Vererbung feldweise auf genehmigte Einstellungen erweitern; false, null gemäß Feldsemantik, 0 und Sperren erhalten. |
| T105 — Dynamische Änderung | PARTIAL | Beibehalten | 8,11 | 2,5,6,13 | Aktuelle native Auswahl und Readback bleiben erforderlich; simulierte Picker-Antworten belegen keine Live-Kompatibilität. |
| T106 — Nutzerpriorität | PASS | Präzisieren | 8,9 | 2,6,11 | Model-/Effort-Vererbung feldweise auf genehmigte Einstellungen erweitern; false, null gemäß Feldsemantik, 0 und Sperren erhalten. |
| T107 — Pre-Send-Prüfung | PARTIAL | Beibehalten | 8,11 | 2,5,6,13 | Aktuelle native Auswahl und Readback bleiben erforderlich; simulierte Picker-Antworten belegen keine Live-Kompatibilität. |
| T108 — Tatsächliche Korrektur | BLOCKED | Beibehalten | 8,11 | 2,5,6,13 | Aktuelle native Auswahl und Readback bleiben erforderlich; simulierte Picker-Antworten belegen keine Live-Kompatibilität. |
| T109 — Readback nach Korrektur | BLOCKED | Beibehalten | 8,11 | 2,5,6,13 | Aktuelle native Auswahl und Readback bleiben erforderlich; simulierte Picker-Antworten belegen keine Live-Kompatibilität. |
| T110 — Wiederholte Prüfung | PARTIAL | Beibehalten | 8,11 | 2,5,6,13 | Aktuelle native Auswahl und Readback bleiben erforderlich; simulierte Picker-Antworten belegen keine Live-Kompatibilität. |
| T111 — Verfügbare Optionen | BLOCKED | Beibehalten | 8,11 | 2,5,6,13 | Aktuelle native Auswahl und Readback bleiben erforderlich; simulierte Picker-Antworten belegen keine Live-Kompatibilität. |
| T112 — Race Condition | PARTIAL | Beibehalten | 8,11 | 2,5,6,13 | Aktuelle native Auswahl und Readback bleiben erforderlich; simulierte Picker-Antworten belegen keine Live-Kompatibilität. |
| T113 — Fehlende Einstellung | PARTIAL | Beibehalten | 8,11 | 2,5,6,13 | Aktuelle native Auswahl und Readback bleiben erforderlich; simulierte Picker-Antworten belegen keine Live-Kompatibilität. |
| T114 — Nutzungslimit | PASS | Beibehalten | 10,11 | 6,8,9 | Login, persönliche Freigaben und Plattformlimits gelten auch bei automatischer oder delegierter Konfiguration. |
| T115 — Produktive Integration | PARTIAL | Beibehalten | 8,11 | 2,5,6,13 | Aktuelle native Auswahl und Readback bleiben erforderlich; simulierte Picker-Antworten belegen keine Live-Kompatibilität. |
| T116 — Watchdog | PASS | Beibehalten | 11 | 6,9 | Bestätigten technischen Zustand nutzen; tatsächlich aktives Denken niemals allein wegen verstrichener Zeit neu laden. |
| T117 — Zustandsunterscheidung | PASS | Beibehalten | 11 | 6,9 | Bestätigten technischen Zustand nutzen; tatsächlich aktives Denken niemals allein wegen verstrichener Zeit neu laden. |
| T118 — Lange Generierung | PASS | Beibehalten | 11 | 6,9 | Bestätigten technischen Zustand nutzen; tatsächlich aktives Denken niemals allein wegen verstrichener Zeit neu laden. |
| T119 — Minimale Recovery | PASS | Präzisieren | 11,12 | 5,6,7,9,13 | Konservativen Zustellabgleich und Retries erhalten; Reload nach Pause beheben und kontextbasierte Recovery erweitern. |
| T120 — Tatsächlicher Reload | PARTIAL | Präzisieren | 11,12 | 5,6,7,9,13 | Konservativen Zustellabgleich und Retries erhalten; Reload nach Pause beheben und kontextbasierte Recovery erweitern. |
| T121 — Zustellabgleich | PARTIAL | Präzisieren | 11,12 | 5,6,7,9,13 | Konservativen Zustellabgleich und Retries erhalten; Reload nach Pause beheben und kontextbasierte Recovery erweitern. |
| T122 — Keine blinde Wiederholung | PASS | Präzisieren | 11,12 | 5,6,7,9,13 | Konservativen Zustellabgleich und Retries erhalten; Reload nach Pause beheben und kontextbasierte Recovery erweitern. |
| T123 — Wiederholte technische Fehler | PASS | Präzisieren | 11,12 | 5,6,7,9,13 | Konservativen Zustellabgleich und Retries erhalten; Reload nach Pause beheben und kontextbasierte Recovery erweitern. |
| T124 — Neue Chatbindung | PASS | Präzisieren | 5,11,12 | 6,7,9,13 | Kontrollierte Bindung, Generation und Position erhalten; tatsächlichen Kontext-/Hilfschatpfad und native Zielwahl ergänzen. |
| T125 — Vollständiger Recovery-Checkpoint | PASS | Präzisieren | 5,11,12 | 6,7,9,13 | Kontrollierte Bindung, Generation und Position erhalten; tatsächlichen Kontext-/Hilfschatpfad und native Zielwahl ergänzen. |
| T126 — Netzwerkunterbrechung | PASS | Präzisieren | 11,12 | 5,6,7,9,13 | Konservativen Zustellabgleich und Retries erhalten; Reload nach Pause beheben und kontextbasierte Recovery erweitern. |
| T127 — Backoff | PASS | Präzisieren | 11,12 | 5,6,7,9,13 | Konservativen Zustellabgleich und Retries erhalten; Reload nach Pause beheben und kontextbasierte Recovery erweitern. |
| T128 — Anmeldung und Benutzerfreigaben | PASS | Beibehalten | 10,11 | 6,8,9 | Login, persönliche Freigaben und Plattformlimits gelten auch bei automatischer oder delegierter Konfiguration. |
| T129 — Plattformlimit | PASS | Beibehalten | 10,11 | 6,8,9 | Login, persönliche Freigaben und Plattformlimits gelten auch bei automatischer oder delegierter Konfiguration. |
| T130 — Browserabsturz | PARTIAL | Präzisieren | 7,11 | 4,5,6,9,13 | Unklare Zustellung weiterhin abgleichen; konfigurierte Wiederaufnahme, Zeitplanstatus und verlorene temporäre Bindung behandeln. |
| T131 — Standby | PASS | Präzisieren | 7,11 | 4,5,6,9,13 | Unklare Zustellung weiterhin abgleichen; konfigurierte Wiederaufnahme, Zeitplanstatus und verlorene temporäre Bindung behandeln. |
| T132 — Extension-Lebenszyklus | PARTIAL | Präzisieren | 7,11 | 4,5,6,9,13 | Unklare Zustellung weiterhin abgleichen; konfigurierte Wiederaufnahme, Zeitplanstatus und verlorene temporäre Bindung behandeln. |
| T133 — Hintergrunddrosselung | PARTIAL | Präzisieren | 7,11 | 4,5,6,9,13 | Unklare Zustellung weiterhin abgleichen; konfigurierte Wiederaufnahme, Zeitplanstatus und verlorene temporäre Bindung behandeln. |
| T134 — Veraltete Timer | PASS | Beibehalten | 7,11,15 | 3,4,5,8,9,13 | Zyklus-, Steuerungs- und Ticketidentität müssen verspätete Timer, Freigaben, Beobachtungen und konkurrierende Änderungen abweisen. |
| T135 — Mehrere Tabs | PARTIAL | Präzisieren | 5,7 | 3,5,6 | Aktive physische Chatbelegung exklusiv halten und gleichzeitig gemeinsame Konfiguration über Workflows zulassen. |
| T136 — Geänderte Chat-URL | PASS | Präzisieren | 5,8 | 2,6,9 | Pauschalen Ausschluss temporärer/vorläufiger URLs durch Dokument-/Visitbindung ausdrücklich temporärer Chats ersetzen. |
| T137 — Geänderte Oberfläche | PARTIAL | Präzisieren | 11,12 | 5,6,7,9,13 | Konservativen Zustellabgleich und Retries erhalten; Reload nach Pause beheben und kontextbasierte Recovery erweitern. |
| T138 — Unvollständige Ausgaben | PASS | Präzisieren | 11,12 | 5,6,7,9,13 | Konservativen Zustellabgleich und Retries erhalten; Reload nach Pause beheben und kontextbasierte Recovery erweitern. |
| T139 — Abgeschnittene Antwort | PASS | Präzisieren | 11,12 | 5,6,7,9,13 | Konservativen Zustellabgleich und Retries erhalten; Reload nach Pause beheben und kontextbasierte Recovery erweitern. |
| T140 — Speicherverbrauch | PARTIAL | Präzisieren | 11,13,19 | 3,7,9,13 | Archive, Verbrauchsbelege und Ereignisse begrenzen; Wiederholungen über Modulgrenzen prüfen. Begrenzte Retries erfassen weder Inhaltskopien noch Wachstum. |
| T141 — Begrenzte Protokolle | PASS | Präzisieren | 11,13,19 | 3,7,9,13 | Archive, Verbrauchsbelege und Ereignisse begrenzen; Wiederholungen über Modulgrenzen prüfen. Begrenzte Retries erfassen weder Inhaltskopien noch Wachstum. |
| T142 — Fehlerdiagnose | BLOCKED | Präzisieren | 7,15,16 | 5,10,11,13 | Gemeinsamer Canvas mit aktuellen beobachteten Zuständen, Steuerung, Ausführungsumfang und verständlichen Blockern. |
| T143 — Recovery-Isolation | PASS | Präzisieren | 11,12 | 5,6,7,9,13 | Konservativen Zustellabgleich und Retries erhalten; Reload nach Pause beheben und kontextbasierte Recovery erweitern. |
| T144 — Globaler Notstopp | PASS | Präzisieren | 7,11 | 5,8,9,11 | Pause eines Plans ist kein dauerhafter globaler Notstopp; auch neue Reloads und Zustimmungsklicks verhindern. |
| T145 — Vollständiger Wiederanlaufabgleich | PARTIAL | Präzisieren | 7,11 | 4,5,6,9,13 | Unklare Zustellung weiterhin abgleichen; konfigurierte Wiederaufnahme, Zeitplanstatus und verlorene temporäre Bindung behandeln. |
| T146 — Code-Audit | PARTIAL | Beibehalten | 3,17,18,19 | 1,12,13 | Tatsächliche Aufrufkette und abschließenden unabhängigen Review nutzen; gezielte Prüfung ist keine Vollprüfung fremder Laufzeiten. |
| T147 — Aufrufstellen | PARTIAL | Beibehalten | 3,17,18,19 | 1,12,13 | Tatsächliche Aufrufkette und abschließenden unabhängigen Review nutzen; gezielte Prüfung ist keine Vollprüfung fremder Laufzeiten. |
| T148 — Konsolidierung | PASS | Beibehalten | 3,17,18,19 | 1,12,13 | Tatsächliche Aufrufkette und abschließenden unabhängigen Review nutzen; gezielte Prüfung ist keine Vollprüfung fremder Laufzeiten. |
| T149 — Gemeinsame Pipeline-Engine | PASS | Beibehalten | 3,17,18,19 | 1,12,13 | Tatsächliche Aufrufkette und abschließenden unabhängigen Review nutzen; gezielte Prüfung ist keine Vollprüfung fremder Laufzeiten. |
| T150 — Minimale Abhängigkeiten | PASS | Beibehalten | 3,17 | 1,12 | Vorhandene Graph-Abhängigkeiten dienen konkreten Editorfunktionen; gemeinsame vorhandene Mechanismen bevorzugen. |
| T151 — Gezielte Open-Source-Recherche | PASS | Beibehalten | 8,17 | 1,6,7,12 | Quellen/Lizenzen erhalten und tatsächlich nutzbare native Picker-, Export- und Zielmechanismen vergleichen. |
| T152 — Herkunft und Kompatibilität | PASS | Beibehalten | 8,17 | 1,6,7,12 | Quellen/Lizenzen erhalten und tatsächlich nutzbare native Picker-, Export- und Zielmechanismen vergleichen. |
| T153 — Bestehende Regressionstests | PARTIAL | Beibehalten | 17,19 | 1,12,13 | Bestehende Regressionstests erneut ausführen; optionale Browserkompatibilität gesondert berichten. |
| T154 — Red-Green-Nachweis | PASS | Beibehalten | 19 | 1,5,7,9,13 | Genaue rote Reproduktionen erhalten; die vier aktuellen Fehler werden in den zuständigen Tasks Regressionstests. |
| T155 — Datenmigration | PARTIAL | Präzisieren | 18,19,20 | 1,12,13 | Aktuelle Paket-, Migrations- und Codeprüfungen reproduzieren; Installation/Live-Kompatibilität benötigen eigene reale Belege. |
| T156 — Funktionswechselwirkungen | PARTIAL | Beibehalten | 4,7,11,19 | 3,4,5,6,7,8,9,13 | Integrierte Szenarien an öffentlichen Schnittstellen für Parallelität, Gruppen, Zeit, Quellen, Einstellungen und Recovery ergänzen. |
| T157 — Race Conditions | PASS | Beibehalten | 7,11,15 | 3,4,5,8,9,13 | Zyklus-, Steuerungs- und Ticketidentität müssen verspätete Timer, Freigaben, Beobachtungen und konkurrierende Änderungen abweisen. |
| T158 — Persistenzgröße | PARTIAL | Präzisieren | 11,13,19 | 3,7,9,13 | Archive, Verbrauchsbelege und Ereignisse begrenzen; Wiederholungen über Modulgrenzen prüfen. Begrenzte Retries erfassen weder Inhaltskopien noch Wachstum. |
| T159 — Vermeidung unnötiger KI-Aufrufe | PASS | Präzisieren | 3,4,7 | 3,5,13 | Mechanische Übergänge und optionale Zweige erhalten; feste Rollennamen oder Pflicht-Supervisor entfernen. |
| T160 — Bedienbarkeit | BLOCKED | Präzisieren | 7,15,16 | 5,10,11,13 | Gemeinsamer Canvas mit aktuellen beobachteten Zuständen, Steuerung, Ausführungsumfang und verständlichen Blockern. |
| T161 — Tatsächliches Installationspaket | PARTIAL | Präzisieren | 18,19,20 | 1,12,13 | Aktuelle Paket-, Migrations- und Codeprüfungen reproduzieren; Installation/Live-Kompatibilität benötigen eigene reale Belege. |
| T162 — Automatische Thinking-Integration | PARTIAL | Beibehalten | 8,11 | 2,5,6,13 | Aktuelle native Auswahl und Readback bleiben erforderlich; simulierte Picker-Antworten belegen keine Live-Kompatibilität. |
| T163 — Vollständige hybride Ausführung | PARTIAL | Beibehalten | 4,7,11,19 | 3,4,5,6,7,8,9,13 | Integrierte Szenarien an öffentlichen Schnittstellen für Parallelität, Gruppen, Zeit, Quellen, Einstellungen und Recovery ergänzen. |
| T164 — Intelligente Zusammenarbeit | BLOCKED | Szenario | 1,3,4 | 13 | Fachliche Planung, Worker, Reviewer und Pilot sind Nutzerkonfiguration, keine vorgeschriebene Produkt-Agentenhierarchie. |
| T165 — Vollständiger Strategiewechsel | PARTIAL | Präzisieren | 7,15 | 2,5,10,11,13 | Core-Revisionsprüfung und Rückstellung vorhanden; reproduziertes Überschreiben durch alten Supervisor verlangt Bindung an die Ursprungsrevision. |
| T166 — Vollständige technische Recovery | PARTIAL | Präzisieren | 11,12 | 5,6,7,9,13 | Konservativen Zustellabgleich und Retries erhalten; Reload nach Pause beheben und kontextbasierte Recovery erweitern. |
| T167 — Tatsächliche fachliche Wiederaufnahme | PARTIAL | Präzisieren | 5,11,12 | 6,7,9,13 | Kontrollierte Bindung, Generation und Position erhalten; tatsächlichen Kontext-/Hilfschatpfad und native Zielwahl ergänzen. |
| T168 — Langzeit-Stresstest | PARTIAL | Präzisieren | 11,13,19 | 3,7,9,13 | Archive, Verbrauchsbelege und Ereignisse begrenzen; Wiederholungen über Modulgrenzen prüfen. Begrenzte Retries erfassen weder Inhaltskopien noch Wachstum. |
| T169 — Universelle Anwendbarkeit | PARTIAL | Präzisieren | 1,2,3 | 3,7,11,13 | Mehrere unabhängige generische Konfigurationen prüfen; benannter Privatpilot und feste Rollen bleiben optionale Beispiele. |
| T170 — Vollständiger example-project pilot | BLOCKED | Szenario | 1,3,4 | 13 | Fachliche Planung, Worker, Reviewer und Pilot sind Nutzerkonfiguration, keine vorgeschriebene Produkt-Agentenhierarchie. |
| T171 — Prüfung auf weitere unbekannte Fehler | PARTIAL | Beibehalten | 3,17,18,19 | 1,12,13 | Tatsächliche Aufrufkette und abschließenden unabhängigen Review nutzen; gezielte Prüfung ist keine Vollprüfung fremder Laufzeiten. |
| T172 — Abschlussprüfung des ausgelieferten Produkts | PARTIAL | Präzisieren | 18,19,20 | 1,12,13 | Aktuelle Paket-, Migrations- und Codeprüfungen reproduzieren; Installation/Live-Kompatibilität benötigen eigene reale Belege. |

### Historische native und produktive Nachweise

Für eine neue native Abnahme muss ein unabhängiger Prüfer den beobachteten Chat beziehungsweise die Space-Seite zurücklesen und den Nachweis an Prüfzeile und endgültiges ZIP binden. Technische Bindung, synthetische Antwort und fachliche Wiederaufnahme bleiben getrennte Aussagen.

Der lokale Nachweis `dist/orchestrator-live-proof.json` enthält `format: 1`, `version`, `sha256` und `rows`. Jede Zeile enthält `id`, `level`, `observedAt`, `observation` und `readBack` mit `at`, `method`, `url` und `finding`. Für LIVE END-TO-END kommen die installierte Erweiterungs-ID und ihre konkrete Ausführungsquittung hinzu.

Der Prüfer signiert die unveränderten JSON-Bytes mit Ed25519 und legt die Signatur als `dist/orchestrator-live-proof.sig` ab. `ORCHESTRATOR_LIVE_PUBLIC_KEY` verweist auf den separat bereitgestellten öffentlichen PEM-Schlüssel. Die Registry verwendet `dist/orchestrator-live-proof.json#Tnnn`. Solche aktuellen Belege liegen für diese Prüfung nicht vor.
