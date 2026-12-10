# Modell- und Thinking-Auswahl

## Herkunft

`orchestrator/picker.js` übernimmt Teile der nativen Modell- und Denkstufenwahl aus `ChatGPT-Exporter-3.1.0-DE.js (locally supplied MIT-licensed source)`, Block `Local extension: Chat defaults`, Zeilen 13996–14313. Die untersuchte lokale Datei hat SHA-256 `da8eaf4549baca68e2a2903b996e517442f50f2ae10d7818555d633705192f56`. Ihr Userscript-Kopf nennt pionxzh und die deutsche Community-Fassung mit MIT-Lizenz. Der öffentliche Exporter dient als Herkunfts- und Lizenzreferenz. [ChatGPT Exporter](https://github.com/pionxzh/chatgpt-exporter) · [MIT-Lizenz des Exporters](https://github.com/pionxzh/chatgpt-exporter/blob/master/LICENSE)

Der übernommene Teil identifiziert den aktiven Composer, bindet das Menü an dessen Auslöser, nutzt sichtbare native Optionen und ändert den Thinking-Regler in begrenzten Schritten. Der Adapter prüft anschließend das gewählte Paar erneut. Er selektiert Modelle anhand belegbarer IDs. Fehlen eindeutige Metadaten, pausiert der Testpfad. Die Quellskripte im Tampermonkey-Ordner bleiben unverändert.

## Prüfung und Ausführung

`preferences.js` prüft die tatsächliche Auswahl für eine konkrete neue Zustellreservierung. Nutzerregeln haben Vorrang. Ein ausdrücklich konfigurierter Ersatzwert gilt nur bei nachweislich fehlender bevorzugter Einstellung. Sperrsignale wie ein Plattformlimit haben Vorrang vor der Modellauswahl.

Die isolierte Chromium-Fixture `tests/browser-picker.fixture.html` enthält Prüfungen für den Picker. Sie prüft existierende Entwürfe, verdeckte Hintergrundchats, die native direkte Auswahl und den begrenzten Regler, fehlende Optionen, mehrdeutige Metadaten, geänderte Auswahl und den Wechsel des aktiven Chats während einer Auswahl. Die Datei enthält ausschließlich synthetische Chats und Optionen. Das Chromium-Trennen lässt sich mit einem frischen `--user-data-dir` und der lokalen Fixture als `file:`-URL nachvollziehen. Das Ergebnis steht in `#result`.

Der manuelle Einstieg `launch.js` startet den Picker über das Studio-Symbol im exakt gebundenen, sichtbaren Zielchat eines reservierten Schritts. Chromium gewährt für diese Geste temporären Zugriff auf den aktiven Tab. Der Aufruf bleibt an dasselbe Dokument gebunden. Im Studio lässt sich das für 15 Sekunden gültige Ergebnis für die zugehörige Reservierung übernehmen. Der manuelle Abgleich bleibt verfügbar, wenn die Oberfläche, der Browser oder der Kontozugang den nativen Weg verhindert. [Chromium activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)

Beim Öffnen des Studios aus einem anderen Tab läuft keine Picker-Abfrage. Der geprüfte Zustand ist eine kurzfristige Beobachtung. Kontrolliere Auswahl und Chat direkt vor dem eigenen Senden erneut. Eine authentifizierte Ende-zu-Ende-Prüfung mit einem echten ChatGPT-Web-Chat bleibt offen.

## Automatische Ausführung ab 0.3.1

`browser-worker.js` injiziert denselben Picker ausschließlich in den gebundenen Chat. `browser-page.js` prüft den leeren Composer und liest oder ändert Modell und Thinking vor jeder verwalteten Nachricht; kurz vor dem Klick wird die Auswahl erneut gelesen. Das Ergebnis ist an Ticket, aktuelle Chatadresse und Dokument gebunden. Der automatische Weg verwendet dafür die auf ChatGPT beschränkte Hostberechtigung. Der bisherige manuelle `activeTab`-Weg bleibt erhalten.

Kompatibilitätskorrekturen erkennen den aktuellen sichtbaren ProseMirror-Composer und ignorieren versteckte Stop-Steuerungen. Herkunft dieser Selektor-/Sichtbarkeitsmuster ist [Prompt Stacker 1.6.3](https://github.com/thegreatLUCY/prompt-stacker/tree/f0a860ea1a2c4db01ffae5905651be4632218c42); Attribution und Lizenz stehen in `source-audit.md`.

Die vorhandene Browser-Fixture wurde für das aktuelle Paket nicht erfolgreich in Chromium ausgeführt. Node-/VM-Tests prüfen die Einbindung und Zustellgrenzen; sie belegen keine authentifizierte Auswahl auf der realen ChatGPT-Oberfläche.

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
