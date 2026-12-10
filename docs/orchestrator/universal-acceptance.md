# Einzelabnahme des Universal Orchestrators 0.3.1

Das [zentrale Prüfprotokoll](universal-acceptance.json) enthält unverändert alle **172 Anforderungen** mit Soll, beobachtetem Teilstand, notwendigen Prüfebenen, Status und konkreten Referenzen. Stand dieser Prüfung: **9. Dezember 2026**.

| Ergebnis | Anzahl |
|---|---:|
| PASS | 92 |
| PARTIAL | 60 |
| BLOCKED | 20 |
| FAIL | 0 |
| NOT TESTED | 0 |

**Die Gesamtabnahme ist offen.** Der frisch gelesene vollständige Node-Reporter enthält 428 bestandene Tests ohne Fehler. Node- und VM-Tests sind kein Browser-, Installations-, ChatGPT-/Space- oder Live-Nachweis. Die aktuelle Prüfung übernimmt keine aktiven Browser- oder nativen Belege aus älteren Paketen.

Der automatische Browserpfad ist im Quellcode und in Node-/VM-Integration angebunden. Er prüft Ticket, Chat, Dokument, Budget und Präferenzen und führt begrenzte Zustell-, Beobachtungs- und Handoff-Schritte aus. Tatsächliche Kompatibilität mit der aktuellen ChatGPT-Oberfläche und fachliche Wiederaufnahme sind weiterhin zu prüfen. Aus einem fehlenden Browsernachweis wird weder eine grundsätzlich fehlende Funktion noch ein allgemeines Plattformverbot abgeleitet.

## Prüfebenen und Reproduktion

Die [zentrale Prüfpolicy](../../scripts/orchestrator-acceptance-policy.json) legt Mindestebenen und passende Referenzen fest. Kein Mindestniveau wurde abgesenkt. Jeder aktive Node-Nachweis nennt die genaue Datei und den bestandenen Testnamen. Die neuen `studio-browser-*.test.js` und `studio-runner-races.test.js` laufen unter Node beziehungsweise in einer VM; sie erhalten ausschließlich UNIT- oder INTEGRATION-Zuordnung.

1. `npm run deps:studio` installiert die gepinnten Build-Abhängigkeiten; `npm run package:orchestrator` baut den Erweiterungsordner. `py -3.12 -B scripts/archive-orchestrator.py` erstellt das ZIP und seinen SHA-256-Nachweis.
2. `node --test --test-reporter=./scripts/orchestrator-test-reporter.mjs` erzeugt genaue Node-Testreferenzen. Der finale Release-Lauf muss nach den letzten Änderungen wiederholt werden.
3. Browserprüfungen benötigen einen tatsächlich ausführbaren isolierten Browser und das endgültige Archiv. `scripts/test-orchestrator-browser.ps1` ist der vorhandene Einstieg; dessen bloße Existenz zählt nicht als bestandener Lauf.
4. `npm run gate:orchestrator -- --report` stellt belegte und offene Zeilen dar. Fehlende Browserproof-Dateien ergeben explizite Blocker und keine Installations-/Fixture-Gutschrift. Eine vorhandene veraltete Proof-Datei bleibt ungültig. Die strenge Freigabe benötigt 172 belegte PASS.

`release.sha256` bindet das Prüfprotokoll an das finale Archiv; die Prüfsumme allein ist kein Installationsnachweis. Browser- und Live-Belege müssen zu genau diesem Archiv gehören. Historische Pilotdokumente bleiben separat nachvollziehbar und gelten nicht als Nachweis für 0.3.1.

## Einzelübersicht

Vollständige Aussagen und belegende Referenzen stehen je ID in der JSON-Datei. Ein PARTIAL trotz vorhandener Mindestebene weist auf eine ausdrücklich beschriebene inhaltliche Restprüfung hin.

| ID | Anforderung | Ergebnis | Fehlende Ebene oder Restprüfung |
|---|---|---|---|
| T001 | Wiederverwendung | PARTIAL | BROWSER FIXTURE |
| T002 | Schlanke Extension | PASS | — |
| T003 | Space-Datenquelle | BLOCKED | NATIVE CHATGPT / SPACE |
| T004 | Keine redundante Speicherung | PASS | — |
| T005 | Fachliche Intelligenz | BLOCKED | NATIVE CHATGPT / SPACE |
| T006 | Generischer Code | PASS | — |
| T007 | Steuerungsmodi | PARTIAL | NATIVE CHATGPT / SPACE |
| T008 | Minimalität | PASS | — |
| T009 | Zustellung versus Abschluss | PASS | — |
| T010 | Überlappende Aufträge | PASS | — |
| T011 | Veralteter Checkpoint | PASS | — |
| T012 | Eindeutige Identitäten | PASS | — |
| T013 | Doppelreservierung | PARTIAL | BROWSER FIXTURE |
| T014 | Unklare Zustellung | PASS | — |
| T015 | Veraltete Anweisung | PASS | — |
| T016 | Konkurrierende Ausführung | PASS | — |
| T017 | Fehlerzustände | PASS | — |
| T018 | Bekannte Regressionen | PASS | — |
| T019 | Beliebige Projekte | PASS | — |
| T020 | Normale Einzelchats | PASS | — |
| T021 | Freie Agentennamen | PASS | — |
| T022 | Rollen und Berechtigungen | PASS | — |
| T023 | Variable Agentenzahl | PASS | — |
| T024 | Dynamische Teamänderung | PASS | — |
| T025 | Betrieb ohne Space | PARTIAL | LIVE END-TO-END |
| T026 | Wiederverwendung vorhandener Chats | PASS | — |
| T027 | Projektisolation | PASS | — |
| T028 | Sequenzielle Ausführung | PASS | — |
| T029 | Parallele Ausführung | PASS | — |
| T030 | Hybride Ausführung | PASS | — |
| T031 | Individuelle Abhängigkeiten | PASS | — |
| T032 | Zusammenführung | PASS | — |
| T033 | Bedingte Verzweigung | PASS | — |
| T034 | Begrenzte Wiederholungen | PASS | — |
| T035 | Ereignisgesteuerte Aktivierung | PASS | — |
| T036 | Wartebedingungen | PASS | — |
| T037 | Individuelle Abschlusskriterien | PASS | — |
| T038 | Fehlerisolierung | PASS | — |
| T039 | Ressourcensperren | PASS | — |
| T040 | Ungültige Abhängigkeiten | PASS | — |
| T041 | Manueller Modus | PASS | — |
| T042 | KI-gesteuerter Modus | PARTIAL | NATIVE CHATGPT / SPACE |
| T043 | Hybridmodus | PARTIAL | NATIVE CHATGPT / SPACE |
| T044 | Individuelle Gruppensteuerung | PASS | — |
| T045 | KI-Planübernahme | PARTIAL | NATIVE CHATGPT / SPACE |
| T046 | Validierung | PASS | — |
| T047 | Dynamischer Planwechsel | PASS | — |
| T048 | Mechanische Koordination | PASS | — |
| T049 | Feste und dynamische Prompts | PARTIAL | NATIVE CHATGPT / SPACE |
| T050 | Neue Nutzeranweisung | PARTIAL | NATIVE CHATGPT / SPACE |
| T051 | Fachliche Interpretation | BLOCKED | NATIVE CHATGPT / SPACE |
| T052 | Space-Aktualisierung | BLOCKED | NATIVE CHATGPT / SPACE |
| T053 | Technische Planänderung | PASS | — |
| T054 | Änderungsvorschau | PARTIAL | BROWSER FIXTURE |
| T055 | Kontrollierter Übergang | PASS | — |
| T056 | Versionsprüfung | PASS | — |
| T057 | Vorrang von Nutzerregeln | PARTIAL | NATIVE CHATGPT / SPACE |
| T058 | Rückstellung | PASS | — |
| T059 | Unterstützte Live-Zustellung | PARTIAL | LIVE END-TO-END; NATIVE CHATGPT / SPACE |
| T060 | Gemeinsamer Zustellkern | PASS | — |
| T061 | Manueller Fallback | BLOCKED | LIVE END-TO-END |
| T062 | Batch-Ausführung | PASS | — |
| T063 | Tatsächliches Antwortende | PARTIAL | LIVE END-TO-END |
| T064 | Leerlauf | PASS | — |
| T065 | Abbruchbedingungen | PASS | — |
| T066 | Konkurrierende Sender | PARTIAL | LIVE END-TO-END |
| T067 | Benutzereingaben | PARTIAL | LIVE END-TO-END |
| T068 | Plattformgrenzen | PASS | — |
| T069 | Checkpoints | BLOCKED | NATIVE CHATGPT / SPACE |
| T070 | Kontextübergabe | PASS | — |
| T071 | Kompakter Handoff | PASS | — |
| T072 | Gleiches Projekt | PARTIAL | NATIVE CHATGPT / SPACE |
| T073 | Alte Generation | PASS | — |
| T074 | Pipeline-Position | PASS | — |
| T075 | Erhaltene Freigaben | PASS | — |
| T076 | Automatischer Chatwechsel | PARTIAL | LIVE END-TO-END |
| T077 | Neustart | PARTIAL | BROWSER FIXTURE; INSTALLED PACKAGE |
| T078 | KI-Projektplanung | PARTIAL | NATIVE CHATGPT / SPACE |
| T079 | Eigenständiger Worker | BLOCKED | NATIVE CHATGPT / SPACE |
| T080 | Supervisor-Entlastung | PASS | — |
| T081 | Dynamischer Folgeauftrag | BLOCKED | NATIVE CHATGPT / SPACE |
| T082 | Delta-Verarbeitung | BLOCKED | NATIVE CHATGPT / SPACE |
| T083 | Unabhängige Qualitätsprüfung | PARTIAL | NATIVE CHATGPT / SPACE |
| T084 | Dynamische Arbeitsmodi | PARTIAL | NATIVE CHATGPT / SPACE |
| T085 | Stagnation | PARTIAL | NATIVE CHATGPT / SPACE |
| T086 | Supervisor-Review | BLOCKED | NATIVE CHATGPT / SPACE |
| T087 | Bedarfsorientierter Reviewer | PASS | — |
| T088 | Keine endlose Hierarchie | PARTIAL | NATIVE CHATGPT / SPACE |
| T089 | Fachlicher Projektabschluss | PARTIAL | NATIVE CHATGPT / SPACE |
| T090 | Control Center | BLOCKED | BROWSER FIXTURE |
| T091 | Nachvollziehbare Zustände | BLOCKED | BROWSER FIXTURE |
| T092 | Steuerungsgranularität | PARTIAL | BROWSER FIXTURE |
| T093 | Dynamisches Arbeitsbudget | PASS | — |
| T094 | Ressourcen und Präferenzen | PARTIAL | BROWSER FIXTURE |
| T095 | Benutzeraktionen | PARTIAL | BROWSER FIXTURE |
| T096 | Sicherung und Wiederherstellung | PASS | — |
| T097 | Wiederverwendbare Vorlagen | BLOCKED | BROWSER FIXTURE |
| T098 | Effizienzkennzahlen | PASS | — |
| T099 | Kontrollierte Weiterentwicklung | PARTIAL | NATIVE CHATGPT / SPACE |
| T100 | Reproduzierbares Release | PARTIAL | INSTALLED PACKAGE |
| T101 | Vorhandene Implementierung | PASS | — |
| T102 | Wiederverwendung | PASS | — |
| T103 | Individuelle Chatpräferenzen | PASS | — |
| T104 | Einstellungsebenen | PASS | — |
| T105 | Dynamische Änderung | PARTIAL | LIVE END-TO-END |
| T106 | Nutzerpriorität | PASS | — |
| T107 | Pre-Send-Prüfung | PARTIAL | LIVE END-TO-END |
| T108 | Tatsächliche Korrektur | BLOCKED | LIVE END-TO-END |
| T109 | Readback nach Korrektur | BLOCKED | LIVE END-TO-END |
| T110 | Wiederholte Prüfung | PARTIAL | LIVE END-TO-END |
| T111 | Verfügbare Optionen | BLOCKED | BROWSER FIXTURE |
| T112 | Race Condition | PARTIAL | LIVE END-TO-END |
| T113 | Fehlende Einstellung | PARTIAL | BROWSER FIXTURE |
| T114 | Nutzungslimit | PASS | — |
| T115 | Produktive Integration | PARTIAL | LIVE END-TO-END; INSTALLED PACKAGE |
| T116 | Watchdog | PASS | — |
| T117 | Zustandsunterscheidung | PASS | — |
| T118 | Lange Generierung | PASS | — |
| T119 | Minimale Recovery | PASS | — |
| T120 | Tatsächlicher Reload | PARTIAL | LIVE END-TO-END |
| T121 | Zustellabgleich | PARTIAL | LIVE END-TO-END |
| T122 | Keine blinde Wiederholung | PASS | — |
| T123 | Wiederholte technische Fehler | PASS | — |
| T124 | Neue Chatbindung | PASS | — |
| T125 | Vollständiger Recovery-Checkpoint | PASS | — |
| T126 | Netzwerkunterbrechung | PASS | — |
| T127 | Backoff | PASS | — |
| T128 | Anmeldung und Benutzerfreigaben | PASS | — |
| T129 | Plattformlimit | PASS | — |
| T130 | Browserabsturz | PARTIAL | BROWSER FIXTURE; INSTALLED PACKAGE |
| T131 | Standby | PASS | — |
| T132 | Extension-Lebenszyklus | PARTIAL | BROWSER FIXTURE; INSTALLED PACKAGE |
| T133 | Hintergrunddrosselung | PARTIAL | Gezielte Timer-/Tab-Drosselung |
| T134 | Veraltete Timer | PASS | — |
| T135 | Mehrere Tabs | PARTIAL | BROWSER FIXTURE |
| T136 | Geänderte Chat-URL | PASS | — |
| T137 | Geänderte Oberfläche | PARTIAL | BROWSER FIXTURE |
| T138 | Unvollständige Ausgaben | PASS | — |
| T139 | Abgeschnittene Antwort | PASS | — |
| T140 | Speicherverbrauch | PARTIAL | Speicher-, Listener- und Timer-Dauertest des gesamten DOM-Runners |
| T141 | Begrenzte Protokolle | PASS | — |
| T142 | Fehlerdiagnose | BLOCKED | BROWSER FIXTURE |
| T143 | Recovery-Isolation | PASS | — |
| T144 | Globaler Notstopp | PASS | — |
| T145 | Vollständiger Wiederanlaufabgleich | PARTIAL | LIVE END-TO-END |
| T146 | Code-Audit | PARTIAL | SOURCE AUDIT |
| T147 | Aufrufstellen | PARTIAL | Vollständige Prüfung aller betroffenen Aufrufstellen |
| T148 | Konsolidierung | PASS | — |
| T149 | Gemeinsame Pipeline-Engine | PASS | — |
| T150 | Minimale Abhängigkeiten | PASS | — |
| T151 | Gezielte Open-Source-Recherche | PASS | — |
| T152 | Herkunft und Kompatibilität | PASS | — |
| T153 | Bestehende Regressionstests | PARTIAL | BROWSER FIXTURE |
| T154 | Red-Green-Nachweis | PASS | — |
| T155 | Datenmigration | PARTIAL | INSTALLED PACKAGE |
| T156 | Funktionswechselwirkungen | PARTIAL | LIVE END-TO-END |
| T157 | Race Conditions | PASS | — |
| T158 | Persistenzgröße | PARTIAL | Persistenzmessung des umfangreichen automatischen Gesamtlaufs |
| T159 | Vermeidung unnötiger KI-Aufrufe | PASS | — |
| T160 | Bedienbarkeit | BLOCKED | BROWSER FIXTURE |
| T161 | Tatsächliches Installationspaket | PARTIAL | INSTALLED PACKAGE |
| T162 | Automatische Thinking-Integration | PARTIAL | LIVE END-TO-END; INSTALLED PACKAGE |
| T163 | Vollständige hybride Ausführung | PARTIAL | LIVE END-TO-END |
| T164 | Intelligente Zusammenarbeit | BLOCKED | NATIVE CHATGPT / SPACE |
| T165 | Vollständiger Strategiewechsel | PARTIAL | NATIVE CHATGPT / SPACE |
| T166 | Vollständige technische Recovery | PARTIAL | BROWSER FIXTURE |
| T167 | Tatsächliche fachliche Wiederaufnahme | PARTIAL | NATIVE CHATGPT / SPACE; LIVE END-TO-END |
| T168 | Langzeit-Stresstest | PARTIAL | LIVE END-TO-END; BROWSER FIXTURE |
| T169 | Universelle Anwendbarkeit | PARTIAL | NATIVE CHATGPT / SPACE; INSTALLED PACKAGE |
| T170 | Vollständiger example-project pilot | BLOCKED | NATIVE CHATGPT / SPACE; LIVE END-TO-END |
| T171 | Prüfung auf weitere unbekannte Fehler | PARTIAL | SOURCE AUDIT |
| T172 | Abschlussprüfung des ausgelieferten Produkts | PARTIAL | LIVE END-TO-END; INSTALLED PACKAGE |

## Native und produktive Nachweise

Für eine neue native Abnahme muss ein unabhängiger Prüfer den beobachteten Chat beziehungsweise die Space-Seite zurücklesen und den Nachweis an Prüfzeile und endgültiges ZIP binden. Technische Bindung, synthetische Antwort und fachliche Wiederaufnahme bleiben getrennte Aussagen.

Der lokale Nachweis `dist/orchestrator-live-proof.json` enthält `format: 1`, `version`, `sha256` und `rows`. Jede Zeile enthält `id`, `level`, `observedAt`, `observation` und `readBack` mit `at`, `method`, `url` und `finding`. Für LIVE END-TO-END kommen die installierte Erweiterungs-ID und ihre konkrete Ausführungsquittung hinzu.

Der Prüfer signiert die unveränderten JSON-Bytes mit Ed25519 und legt die Signatur als `dist/orchestrator-live-proof.sig` ab. `ORCHESTRATOR_LIVE_PUBLIC_KEY` verweist auf den separat bereitgestellten öffentlichen PEM-Schlüssel. Die Registry verwendet `dist/orchestrator-live-proof.json#Tnnn`. Solche aktuellen Belege liegen für diese Prüfung nicht vor.
