# Universal Visual Workflow Studio 0.3.1 – Umsetzung und Prüfung

Stand: 9. Dezember 2026. Grundlage sind die 76 Anforderungen aus `the visual workflow requirements`, die vorhandene unveröffentlichte Studio-Implementierung und der bestehende 172-Punkte-Prüfkatalog.

## Ergebnis

Die vorhandene Erweiterung wurde weiterentwickelt und als installierbares Chromium-Paket gebaut. Der automatische Browserpfad, der grafische Editor und der bestehende Ablaufkern sind miteinander verbunden. Die vollständige produktive Abnahme ist noch nicht abgeschlossen: Das Paket konnte in dieser Umgebung nicht im tatsächlich installierten Browser und nicht mit einem angemeldeten ChatGPT-/Space-Konto geprüft werden.

Das ZIP enthält 30 Dateien und ist 300570 Bytes groß. SHA-256:

`8affdaa5065b9ff6418965bd0b61b7d6a7a4dac7e25320f4db01c6e82b959dda`

## Was umgesetzt wurde

### Flexible Abläufe

Der bestehende Kern verarbeitet sequentielle, parallele und gemischte Arbeit. ALL-/ANY-Verknüpfungen, Ergebnispfade, Ereignisse und Ressourcen können kombiniert werden. Eine Zusammenführung wartet auf ihre ausgewählten Voraussetzungen; unabhängige Arbeit darf weiterlaufen. Verschachtelte Gruppen und erfolgreiche Wiederholungszyklen bleiben von technischen Wiederholungsversuchen getrennt. Alte Ergebnisse und Ereignisse geben keinen neueren Durchlauf frei.

Manuelle oder automatische Ausführung wird von Ablauf über Gruppe und Chat bis zum Schritt vererbt; die engere Vorgabe gewinnt. Ein einzelner manueller Schritt kann ausdrücklich gestartet werden. Ein KI-Plan darf vorhandene manuelle Schritte oder menschliche Freigaben nicht entfernen oder abschwächen. Änderungen an laufender Arbeit werden bei Bedarf bis zur sicheren Grenze vorgemerkt. Ein Layoutwechsel beeinflusst keine Abhängigkeiten oder bereits erfolgten Zustellungen.

### Prompts und Supervisor

Statischer Text, Vorlagen, Arbeitsreferenzen, Variablen und Ergebnisse vorheriger Schritte lassen sich kombinieren. Ein Promptgenerator ist ein normaler Schritt in einem zugeordneten Chat. Seine Ausgabe kann mehrere andere Chats versorgen. Quellen lassen sich nach Aufgabe, Chat oder Gruppe finden; Gruppen können aus einem anderen Ablauf mit neuer Chatzuordnung übernommen werden. Kopien übernehmen keine alten Ergebnisse oder ausgegebenen Budgets.

R07 ist keine fest eingebaute Sonderrolle. Ein beliebiger ausgewählter Chat kann Planvorschläge liefern, und weitere Review- oder Generatorchats lassen sich als gewöhnliche Schritte einfügen. Automatische Planänderungen müssen ausdrücklich für einen Chat aktiviert sein. Die Übernahme läuft durch dieselbe Core-Validierung; sie darf Rechte, Budgets, verbindliche Modellvorgaben oder genehmigte Parallelität nicht erhöhen. Die fachliche Planung bleibt bei den Chats und optionalen Space-Seiten. Der Browser speichert nur für die Ausführung benötigte Konfiguration, begrenzte Ergebnisübergaben und Zustellmetadaten.

### Grafischer Editor

Der vorhandene React-Flow-Editor bleibt die Grundlage. Ergänzt wurden Vorschauen für das Einfügen auf Verbindungen und aus dem Knotenmenü, Auswahl eines bestehenden Pfades, verschachteltes Kopieren und Wiederverwenden von Gruppen, Quellenwahl, bestehende Chat-Tabs als Auswahl und korrekte Undo-/Redo-Kürzel. Das Budget des zugeordneten Chats ist im seitlichen Schritt-Inspector editierbar.

Ausführungs- und Prompt-Verbindungen sind unterscheidbar. Die Übersicht zählt jeden konfigurierten Chat einmal. Karten und Inspector zeigen beobachtete Arbeit, Blocker, Voraussetzungen, letzte verifizierte Modell-/Thinking-Auswahl und Nachweise. Eine veraltete oder fehlende Beobachtung wird nicht als laufende Generierung dargestellt. Die tatsächliche visuelle Qualität im Browser bleibt unverifiziert.

### Automatische Zustellung und Thinking

Vier kleine Integrationsmodule verbinden den bestehenden Core mit dem Browser: `browser-binding.js`, `browser-runner.js`, `browser-page.js` und `browser-worker.js`. Die bestehenden YOLO-Composer-Helfer und der bereits aus dem lokalen Tampermonkey-Skript übernommene Picker werden verwendet. Das Paket führt keine zweite fremde Queue oder externe Agentenplattform ein.

Vor jeder verwalteten Nachricht werden Chat, Ticket, leeres Eingabefeld, tatsächliches Modell und Thinking geprüft. Der Picker kann Abweichungen korrigieren; unmittelbar vor dem Sendeklick werden die Auswahl und die Zielbindung nochmals kontrolliert. Nicht eindeutig verfügbare Optionen blockieren den Versand. Ein Ersatzwert braucht eine vorher konfigurierte Freigabe und eine nachweislich fehlende bevorzugte Option.

Vor möglichen Seiteneffekten werden Reservierungen und Zustellabsichten gespeichert. Der Runner bestätigt nur die exakt zugehörige sichtbare Nutzernachricht. Ein geleertes Eingabefeld allein ist kein Zustellbeleg. Bei einem Neustart wird eine unklare Nachricht abgeglichen und nicht automatisch erneut gesendet. Bewusste Pausen bleiben gegenüber verspäteten Browserantworten wirksam.

### Recovery und Chatwechsel

Sichtbares Denken oder Generieren führt zu keinem zeitgesteuerten Abbruch. Ein bestätigter Stillstand mit vollständig geladener Seite und leerem Eingabefeld erlaubt höchstens zwei Reloads; nach jedem Reload wird dessen Wirkung erst beobachtet. Login, Plattformlimits, manuelle Entwürfe und unbekannte Oberflächen bleiben konkrete Blocker.

Ein Ersatzchat benötigt einen zum aktuellen Auftrag gehörenden Checkpoint oder eine ausdrücklich konfigurierte Arbeitsreferenz. Die neutrale Übergabenachricht und der danach fortgesetzte Auftrag verbrauchen jeweils Budget. Eine neue dauerhafte Adresse muss zum belegbaren ursprünglichen Projekt gehören. Die logische Rolle, Aufgabe, Quellen, Abhängigkeiten und ausgegebenen Budgets bleiben erhalten. Bei einem normalen Chat ohne Projekt ist die entsprechende eigenständige Fortsetzung möglich.

Die Übergabereservierung besitzt einen eigenen dauerhaften Zustellvorgang. Ein während der Übergabe gesetztes Pause-Signal wird atomar respektiert. Eine Navigation in einen anderen vorhandenen Chat desselben Projekts vor dem Sendeklick wird verworfen; sie darf nicht versehentlich zur Übergabe führen.

## Konkrete behobene Fehler

1. Globale und für einen Durchlauf bestätigte Ereignisse wurden nicht zuverlässig gemeinsam berücksichtigt.
2. Wiederhergestellte Ergebnisse konnten zum falschen Durchlauf gehören; Verbrauch musste auch nach Wiederholungen und Agentenwechseln eindeutig erhalten bleiben.
3. Vorgemerkte Planänderungen und Checkpoints konnten beim Wiederherstellen oder Chatwechsel verloren gehen.
4. Ein alter Checkpoint desselben Agenten konnte fälschlich einem neuen Auftrag zugeordnet werden.
5. Ein unterbrochener Antworttext konnte als vollständig oder ein tatsächlich ruhender Chat als generierend dargestellt werden.
6. Eine normale Antwortquelle wurde durch einen Chatlink ersetzt; Folgeschritte erhielten dadurch nicht den benötigten generierten Text.
7. Eine nach Core-Reservierung unterbrochene Rückmeldung konnte den Runner von seiner Reservierung trennen. Dauerhafte Eigentumskennungen verhindern außerdem das Übernehmen eines konkurrierenden manuellen Entwurfs.
8. Eine pausierte Wiederaufnahme konnte den noch benötigten Reservierungsvermerk löschen.
9. Ein verlorener Rückkanal nach der Übergabereservierung konnte die Arbeit ohne zugehörigen Übergabeauftrag stehen lassen.
10. Eine während einer Browserbeobachtung gesetzte manuelle Pause konnte von automatischer Netzwerk-Recovery oder Übergabefortsetzung übergangen werden.
11. Nach dem zweiten Reload konnte unmittelbar ein Ersatzchat entstehen, bevor die Wirkung des Reloads geprüft wurde.
12. Ein Seitenwechsel innerhalb desselben Projekts konnte zwischen Picker-Prüfung und Sendeklick einen fremden vorhandenen Chat zum Ziel machen.
13. Manuelles Senden während einer Wartephase konnte als sicher nicht gesendet gelten; der Ausgang wird jetzt anhand des tatsächlichen Belegs als gesendet oder unklar behandelt.
14. Eine KI-Planänderung konnte bestehende menschliche Freigaben abschwächen oder entfernen.
15. Versteckte Composer, überlappende Nutzernachrichten-Selektoren und eine Rückmeldevorlage im eigenen Prompt konnten falsch ausgewertet werden.
16. Historische Browser-/Installationsnachweise wurden in der Abnahmeliste für das neue Paket fortgeführt; diese aktiven Altbelege wurden entfernt.

## Wiederverwendung

React Flow, Dagre, React, der vorhandene YOLO-Adapter und der lokale Tampermonkey-Picker wurden weiterverwendet. Aus Prompt Stacker 1.6.3 stammen gezielt aktuelle Selektor- und Sichtbarkeitsmuster; dessen fremde Sendeschleife wurde nicht eingebaut. Die Lizenz steht im ausgelieferten Quellennachweis.

Aktuelle Rollover- und Picker-Quellen wurden untersucht, darunter Evolution404 und Oracle. Deren komplette Laufzeiten wurden nicht übernommen: Der generische Startseitenwechsel belegt keine Projektkontinuität, und ein großer CLI/CDP-Picker wäre keine kleine Erweiterung des vorhandenen Adapters. Die Herkunft und die genauen Entscheidungen stehen in `source-audit.md` und `picker-provenance.md`. Es wird keine vollständige Codeübernahme von ChatSequel, Handoff oder Oracle behauptet.

## Frische Prüfung

| Prüfung | Ergebnis |
|---|---|
| Vollständige Node-Suite | 428 bestanden, keine Fehler |
| Darin: gezielte Browseradapter-/Runner-/Worker-/Belegtests | 42 bestanden; Node und VM, keine echte Browserausführung |
| Visual-Modelltests | 10 bestanden |
| Unabhängige Nachprüfung der konkreten Fehlerfälle | Repros mit Assertions erfolgreich; keine verbleibenden reproduzierbaren kritischen Fehler in diesem geprüften Umfang |
| JavaScript-Syntax und `git diff --check` | Erfolgreich |
| Produktionsbuild und Archiv | 30 Dateien, einschließlich benötigter Laufzeitmodule und Lizenzen |
| Exakter Paketabgleich | Inhalt und SHA-256 gegen den aktuellen Quellstand geprüft |
| Browser-Fixture für grafische Bedienung | 13 Prüfungen vorhanden; nicht erfolgreich im Browser ausgeführt |
| Gesamtabnahme mit 172 Anforderungen | 92 PASS, 60 PARTIAL, 20 BLOCKED; Gesamtstatus offen |

Die zusätzlichen Regressionen für gefundene Fehler wurden zuerst fehlschlagend ausgeführt und nach der Korrektur wiederholt. Zentrale Mindestprüfebenen wurden nicht herabgesetzt. Ein Node-/VM-Test ersetzt keinen installierten Browser- oder Live-Nachweis. Das strenge Release-Gate beendet die unvollständige Gesamtabnahme daher mit Exit 1; Build und Node-Suite sind davon getrennt erfolgreich.

Reproduktion im Projektordner:

```powershell
npm test
npm run package:orchestrator
python -B scripts/archive-orchestrator.py
npm run gate:orchestrator
```

Die vollständige Einzelmatrix liegt in `universal-acceptance.json`; die Abdeckung der 76 aktuellen Anforderungen in `studio-requirements-0.3.1.md`. Letztere ist eine Quellcodeprüfung: 71 umgesetzt, 2 teilweise und 3 unverifiziert. Sie erklärt die noch fehlende reale Browserdarstellung, Konto-/Space-Ausführung und produktive Gesamtabnahme ausdrücklich.

## Bereitstellung

Die zuvor vorhandenen 41 Änderungen wurden vor der Arbeit im separaten Zweig `visual-studio-implementation` als `0f43f7a` gesichert. Änderungen wurden mit Kommandozeilen-, Datei- und Testwerkzeugen umgesetzt; Computer Use wurde nicht eingesetzt.

Der ausführliche Einstieg steht in `install.md`. Das ZIP kann entpackt und über `chrome://extensions` als entpackte Erweiterung geladen werden. Anschließend die vorgesehenen Chats im Studio zuordnen und den jeweiligen Ablauf ausdrücklich starten. Der vorhandene bestätigte manuelle Weg bleibt verfügbar.

## Noch nicht nachgewiesen

Chromium beendete sich auf dem verfügbaren Windows-Gerät vor dem Aufbau einer Debug-Verbindung. Der reguläre Playwright-Browserdownload in der separaten Testumgebung antwortete mit HTTP 403. Es wurde deshalb keine erfolgreiche Installation, authentifizierte ChatGPT-/Space-Nutzung, Screenshotabnahme oder 24/7-Stabilität behauptet. Ein schlafender oder ausgeschalteter Rechner führt keine Browserarbeit aus. Die technische Hostberechtigung ersetzt keine Prüfung des zulässigen Zugriffs für das tatsächlich verwendete Konto.

Die übrigen offenen Zeilen benennen unter anderem kombinierte Last-/Timer-/Speichergrenzen und breite produktive Integrationsnachweise. Das sind konkrete verbleibende Prüfbereiche; die Gesamtabnahme ist trotz grüner automatisierter Suite nicht vollständig.
