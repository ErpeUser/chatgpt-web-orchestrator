# Modell- und Thinking-Auswahl

## Herkunft

`orchestrator/picker.js` übernimmt Teile der nativen Modell- und Denkstufenwahl aus `ChatGPT-Exporter-3.1.0-DE.js (locally supplied MIT-licensed source)`, Block `Local extension: Chat defaults`, Zeilen 13996–14313. Die untersuchte lokale Datei hat SHA-256 `da8eaf4549baca68e2a2903b996e517442f50f2ae10d7818555d633705192f56`. Ihr Userscript-Kopf nennt pionxzh und die deutsche Community-Fassung mit MIT-Lizenz. Der öffentliche Exporter dient als Herkunfts- und Lizenzreferenz. [ChatGPT Exporter](https://github.com/pionxzh/chatgpt-exporter) · [MIT-Lizenz des Exporters](https://github.com/pionxzh/chatgpt-exporter/blob/master/LICENSE)

Der übernommene Teil identifiziert den aktiven Composer, bindet das Menü an dessen Auslöser, nutzt sichtbare native Optionen und ändert den Thinking-Regler in begrenzten Schritten. Der Adapter prüft anschließend das gewählte Paar erneut. Er selektiert Modelle anhand belegbarer IDs. Fehlen eindeutige Metadaten, pausiert der Testpfad. Die Quellskripte im Tampermonkey-Ordner bleiben unverändert.

## Abgleich mit der bereitgestellten Referenz am 10.12.2026

Die inzwischen eingecheckte [vollständige Nutzerreferenz](../../references/chatgpt-exporter/README.md) hat 15.178 Zeilen und SHA-256 `c3df2b5c09f7d931aead41bb672cda0daa548cd644fecab18069b40f9780a1d4`. Das ist ein anderer Dateistand als die oben dokumentierte frühere Picker-Quelle (`da8eaf45…`). Der frühere vollständige lokale Stand wurde für diesen Abgleich nicht rekonstruiert; eine Bytegleichheit oder vollständige Differenzprüfung wird nicht behauptet. Die bestehende Picker-Attribution und MIT-Lizenz bleiben erhalten.

Der aktuelle Abgleich untersucht konkrete Implementierungen: `chatScope` und native Zustandsleser (14016–14129), gebundene Menüs und begrenzte Aktionen (14130–14234), `chatSelectModel` (14235–14315) und `chatSelectTemporary` einschließlich Personalisierung (14316–14364). Task 6 kann diese Teile in den vorhandenen Picker/Adapter übernehmen. Vorhandene Dokument-/Visit-/Ticketbindung, Entwurfsprüfung, aktuelle Pause-/Stopkontrolle und Readback gelten dabei weiter. Ein Moduswechsel mit Ergebnis `transition` erfordert erneute Beobachtung. Bestehende Chats werden nicht beiläufig in temporäre Chats umgestellt.

Der Userscript-Controller ab 14380, private Session-/Conversation-/Projekt-/Dateizugriffe und Netzwerkbeobachter werden nicht übernommen. Die Projektauswahl des Exporters betrifft Exportlisten und ist kein Nachweis nativer Projektanlage. `exportToMarkdown` ruft private Datenakquisition auf; für Tasks 7/9 sind nur geeignete Formatierungs- und tatsächliche Abschlussmuster übertragbar. Vollständigkeit darf weder aus einem Timeout noch aus einem sichtbaren Teilausschnitt abgeleitet werden. Die [Quellenmatrix](source-audit.md#quellenmatrix-für-die-verbleibenden-lücken) beschreibt die Entscheidungen und geprüften öffentlichen Revisionen.

Task 1 hat keinen Picker-Code verändert. Hash-/Paketlistenprüfung und die 428 erfolgreichen Node-Tests sind Entwicklungsnachweise; eine neue reale Modellauswahl, temporäre Unterhaltung oder authentifizierte Browserausführung wurde dadurch nicht geprüft. Die Referenzdatei ist kein Extension-Paketeintrag.

## Prüfung und Ausführung

`preferences.js` prüft die tatsächliche Auswahl für eine konkrete neue Zustellreservierung. Nutzerregeln haben Vorrang. Ein ausdrücklich konfigurierter Ersatzwert gilt nur bei nachweislich fehlender bevorzugter Einstellung. Sperrsignale wie ein Plattformlimit haben Vorrang vor der Modellauswahl.

Die isolierte Chromium-Fixture `tests/browser-picker.fixture.html` enthält Prüfungen für den Picker. Sie prüft existierende Entwürfe, verdeckte Hintergrundchats, die native direkte Auswahl und den begrenzten Regler, fehlende Optionen, mehrdeutige Metadaten, geänderte Auswahl und den Wechsel des aktiven Chats während einer Auswahl. Die Datei enthält ausschließlich synthetische Chats und Optionen. Das Chromium-Trennen lässt sich mit einem frischen `--user-data-dir` und der lokalen Fixture als `file:`-URL nachvollziehen. Das Ergebnis steht in `#result`.

Der manuelle Einstieg `launch.js` startet den Picker über das Studio-Symbol im exakt gebundenen, sichtbaren Zielchat eines reservierten Schritts. Chromium gewährt für diese Geste temporären Zugriff auf den aktiven Tab. Der Aufruf bleibt an dasselbe Dokument gebunden. Im Studio lässt sich das für 15 Sekunden gültige Ergebnis für die zugehörige Reservierung übernehmen. Der manuelle Abgleich bleibt verfügbar, wenn die Oberfläche, der Browser oder der Kontozugang den nativen Weg verhindert. [Chromium activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)

Beim Öffnen des Studios aus einem anderen Tab läuft keine Picker-Abfrage. Der geprüfte Zustand ist eine kurzfristige Beobachtung. Kontrolliere Auswahl und Chat direkt vor dem eigenen Senden erneut. Eine authentifizierte Ende-zu-Ende-Prüfung mit einem echten ChatGPT-Web-Chat bleibt offen.

## Automatische Ausführung ab 0.3.1

`browser-worker.js` injiziert denselben Picker ausschließlich in den gebundenen Chat. `browser-page.js` prüft den leeren Composer und liest oder ändert Modell und Thinking vor jeder verwalteten Nachricht; kurz vor dem Klick wird die Auswahl erneut gelesen. Das Ergebnis ist an Ticket, aktuelle Chatadresse und Dokument gebunden. Der automatische Weg verwendet dafür die auf ChatGPT beschränkte Hostberechtigung. Der bisherige manuelle `activeTab`-Weg bleibt erhalten.

Kompatibilitätskorrekturen erkennen den aktuellen sichtbaren ProseMirror-Composer und ignorieren versteckte Stop-Steuerungen. Herkunft dieser Selektor-/Sichtbarkeitsmuster ist [Prompt Stacker 1.6.3](https://github.com/thegreatLUCY/prompt-stacker/tree/f0a860ea1a2c4db01ffae5905651be4632218c42); Attribution und Lizenz stehen in `source-audit.md`.

Die vorhandene Browser-Fixture wurde für das aktuelle Paket nicht erfolgreich in Chromium ausgeführt. Node-/VM-Tests prüfen die Einbindung und Zustellgrenzen; sie belegen keine authentifizierte Auswahl auf der realen ChatGPT-Oberfläche.

## Native Ziele und reine Beobachtung — Task 6

Task 6 erweitert den bestehenden Adapter auf dem freigegebenen Task-5-Stand `b91ce7d8b274beebbbded577b6a560fbb8313910`. Aus der oben gehashten bereitgestellten Exporter-Referenz werden die benötigten sichtbaren temporären Controls, expliziten Zustandsmerkmale, gebundenen Personalisierungsmenüs und Readback-Muster im Bereich 14027–14133 und 14316–14364 adaptiert. Der vorhandene strenge Modell-ID-/Effort-Picker bleibt bestehen. Es wird kein Exporter-Controller, Netzwerkbeobachter, privater Session-/Projekt-/Exportzugriff oder Zugangsmaterial übernommen; keine zusätzliche Laufzeitabhängigkeit entsteht.

| Funktion | Tatsächlicher Vertrag | Unterstützungsgrenze |
|---|---|---|
| Existierender Chat | Exakte konfigurierte Adresse; Native Mode/Modell/Effort vor jedem Send erneut prüfen | Kein stiller Ersatz oder Umwandeln bei fehlendem/abweichendem Ziel |
| Neuer Chat | Erst kanonische Eligibility, dann atomarer Anlageauftrag; beobachtete leere Tab-/Dokument-/Visit-Bindung vor Sendreservierung | Ohne eindeutige native Identität bleibt die Anlage blockiert; keine erfundene Chatkennung |
| Gewähltes Projekt | Tatsächliche Projekt-ID aus der nativen Route muss zur Auswahl passen | Kein generischer Startseiten-Fallback, keine Titel-/Slugähnlichkeit als Identitätsbeweis |
| Neues benanntes Projekt | Nur expliziter Name erlaubt nativen Dialog, genau diesen Namen, protokollierte Übermittlung und tatsächlichen Projekt-/Namens-Readback | Ein vorhandenes gleichnamiges Projekt oder bloßes Dialogschließen reicht nicht; unbekannte Übermittlung wird nicht wiederholt |
| Temporärer Chat | Native Zustandsmerkmale lesen, nur neues leeres Ziel verändern, Übergang frisch beobachten | Gleiche Startadresse beweist keine Identität; verlorenes temporäres Dokument nicht aus URL erraten |
| Optionale Personalisierung | Unangefordert unverändert lassen; angefordert nur eindeutige verfügbare native Option wählen und read-back prüfen | Widersprüchliche Zustände, fehlende Option oder Menübindung blockieren; kein angenommener Standard |
| Reines OBSERVE | Bestehendes offenes Ziel ohne Modell-/Modus-/Composeränderung lesen; CURRENT/NEXT im vorhandenen Core | Nur sichtbarer identifizierter vollständiger Turn; kein behaupteter vollständiger Verlauf |

Die öffentliche OpenAI-Anleitung beschreibt die Projektanlage über den Projects-Bereich, dessen Anlageaktion, einen gewählten Namen und die abschließende Anlage. Sie dokumentiert keine belastbaren Dialogrollen, Eingabefeld-Selektoren oder Test-IDs. Der Adapter verlangt deshalb einen eindeutigen sichtbaren Dialog, Eingabe- und Submit-Control sowie anschließende beobachtete Identität; die verwendeten Dialogfälle sind synthetische Entwicklungs-Fixtures, keine Live-DOM-Belege. [OpenAI: Projects in ChatGPT](https://help.openai.com/en/articles/10169521-projects-in-chatgpt)

Die offizielle temporäre Anleitung beschreibt den nativen Modus und die vor der ersten Nachricht angebotenen Personalisierungsoptionen, wenn sie im jeweiligen Konto verfügbar sind. Der Hinweis zum Hinzufügen temporärer Chats zu Projekten betrifft Hinzufügen/Verschieben und begründet keine pauschale erfundene Fähigkeitsmatrix. Der Adapter prüft die konkret vorgefundene Kombination, speichert oder konvertiert sie nicht stillschweigend. [OpenAI: Temporary chat](https://help.openai.com/en/articles/8914046-temporary-chat-in-chatgpt)

Native Mode-/Personalisierungswerte gehen durch dieselbe `Preferences.verify`-Prüfung wie Modell/Effort. Der erlaubte Modell-Fallback erhält die übrigen Anforderungen. Toolbar-Import übernimmt tatsächliche native Werte; manuelle Formulare fragen tatsächlichen Chattyp und gegebenenfalls temporäre Personalisierung ausdrücklich ab. Erwartete Defaults ersetzen keine fehlende Beobachtung.

Ein erster regulärer Send kann dieselbe vorläufige Dokumentbindung mit seiner tatsächlich beobachteten Dauer-URL ergänzen. Voraussetzung sind die passende native Zustellquittung und alle unveränderten bekannten Tab-/Dokument-/Visit-Komponenten; Originalticket, ursprüngliche Vorschlagsautorität, Generation und einzelner Verbrauch bleiben erhalten. Unbekannte Anlagephasen und bereits angeforderte Projekt-/Chat-/Modusaktionen bleiben korreliert über Runner-Neustart und Export/Restore. Es gibt keinen blinden Wiederholungsversuch; unklare native Ergebnisse benötigen weitere explizite Klärung. Ein vollständiger automatischer Recovery-Dialog für solche Fälle wird hier nicht behauptet.

Für Task 7 verwenden normale beobachtete und verwaltete Antworten denselben Turn-Snapshot. Er liest `data-message-id`, `data-turn-id` bzw. native Conversation-Turn-Kennung, eine native numerische Turn-Sequenz und einen belegten Abschlusszustand bzw. ein natives Copy-Response-Control. Reine DOM-Position oder ein ruhiges Timeout genügen nicht für einen gewöhnlichen OBSERVE-Abschluss. Der bestehende STUDIO-/RESULT-Vertrag bleibt bis zur koordinierten Task-7-Migration erhalten; Quellkörper/Persistenz und vollständiger Verlauf/Dateien sind damit nicht vorweggenommen.

**Bewusste Task-Grenze:** Der alte bezahlte Handoff setzt eine dauerhafte Ersatz-URL voraus. Bei explizit temporärem Quell-/Hilfschat stoppt er mit `TEMPORARY_HANDOFF_UNAVAILABLE`, ohne regulären Ersatz, weitere Bootstrap-Zustellung oder erfundene Bindung. Vollständige temporäre Hilfs-/Recovery-Unterhaltungen, Kontextübertragung und Restore bleiben Task 9 (mit dem späteren gemeinsamen Hilfschat-Beleg für Tasks 8/9). Die native NEW-/Mode-Vorbereitung aus Task 6 ist dafür die wiederverwendbare Adapter-Schnittstelle.

**Reviewkorrektur FIXROUND1:** Eine Chatadresse und fehlende temporäre Controls gelten nicht als beobachteter REGULAR-Modus. Der Picker benötigt affirmative, widerspruchsfreie native Modusdaten. Nach dem asynchronen Fortschrittsabgleich liest er den Modus erneut: Ist der Sollzustand bereits erreicht, erfolgt kein weiterer Toggle; unbekannter Zustand blockiert. Im benannten Projekt-Dialog wird zuerst das eindeutige schreibbare Namensfeld geprüft und der bestätigte Name eingetragen. Erst danach wird begrenzt auf denselben aktivierten Submit gewartet; Dialog, Name, Identität und aktuelle Freigabe werden vor Aufzeichnung und Klick erneut geprüft.

Die Projektanlage behält die ursprüngliche native Seite und den beobachteten Visit während der eigenen Submit-Phase. Nur der zugeordnete geschlossene Dialog erlaubt den begrenzten Wechsel zur beobachteten Projektadresse; diese wird anschließend festgehalten und nach Await-Grenzen erneut geprüft. Ein abweichender Seiten-/Visitwechsel oder ein abgeschickter Auftrag ohne bereits zugeordnete Projektadresse bleibt ungeklärt und blockiert. Der gewünschte Name oder eine passende Route allein liefern keinen Anlagenachweis. Diese Grenze kann auch einen nativen Übergang blockieren, dessen Identität die Oberfläche nicht zusammenhängend belegt. Eine spätere ausdrücklich angeforderte native Modus-Transition hat ihre eigene Vorbereitung und darf ihren tatsächlichen neuen Visit liefern; der frühere Projekt-Visit wird nicht zur dauerhaften Zielautorität.

**Entwicklungsnachweise:** Auf dem initialen Task-6-Commit `b00f26db843b58e3096fe4310e777507b7690ad6` bestehen die 15 betroffenen Suiten mit 275/275; der vollständige Testlauf mit 601/601 und der Paketbau mit 30 Dateien, jeweils Exit 0. FIXROUND1 besteht in den acht vereinbarten betroffenen Dateien mit **127/127, Exit 0**. Die unveränderten externen Review-Fälle bestehen mit **3/3**, **1/1** und **1/1**, jeweils Exit 0; die I4-Komposition verwendet tatsächliche Page/Picker/Binding/Runner/Core-Module mit simulierter Worker-Nachrichtengrenze. Frische Gesamt-/Paketprüfung des Fix-Commits und unabhängiger Re-Review folgen durch die Koordination. Der frühere 13-Dateien-Lauf mit 253/253 ist ein Zwischenbeleg. Actual-Module-Komposition umfasst Core/Runner mit Platforms/Binding/Picker/Page gegen eine synthetische native DOM sowie verpackten Worker/Launch/Store/Core/Runner an simulierten Chrome-Grenzen. Die erweiterten HTML-/UI-Browser-Fixtures wurden hier nicht in Chromium ausgeführt. Die aktuellen Gesamt-/Paketnachweise stehen im [Abnahmekatalog](universal-acceptance.md#task-6--issue-11--native-ziele-und-gewöhnliche-antwortbeobachtung); keine authentifizierte Live-ChatGPT-Kompatibilität wird behauptet.

## MIT-Lizenzhinweis

Copyright (c) 2022-Present Pionxzh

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
