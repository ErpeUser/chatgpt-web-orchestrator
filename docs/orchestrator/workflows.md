# Universelle Abläufe

Ein Ablauf kann einen einzelnen Chat steuern oder mehrere Chatgruppen verbinden. Fachliche Entscheidungen und Arbeitsartefakte bleiben im Chat oder in Space. Das Studio verbindet ausgewählte Ergebnisse über bestätigte Referenzen, kompakte Texte oder strukturierte Variablen. Die [Vorlage](workflow.example.json) verbindet eine sequenzielle Gruppe, eine parallele Recherche, eine gemeinsame Voraussetzung und einen Fehlerpfad.

| Feld | Inhalt |
|---|---|
| `id`, `name`, `projectUrl` | Stabile lokale Kennung, sichtbarer Name und optional die bestätigte ChatGPT-Projektadresse. |
| `agents` | Je Agent `id`, `name`, stabile `url`, positives genehmigtes `budget` und optional `permissions` und `preferences`. Eine Chat-ID hat jeweils eine aktive Bindung. |
| `concurrency`, `groupLimits`, `groupParents` | Obergrenzen für gleichzeitig aktive Vorgänge eines Ablaufs und optional einzelner Gruppen. Untergruppen übernehmen die Pausen und Kapazitätsgrenzen ihrer übergeordneten Gruppen. |
| `steps` | Je Schritt `id`, `agent` und mindestens eine Auftragsquelle. Optional sind `title`, `group` und `priority`. Markiere durch ChatGPT vorgeschlagene Schritte als `source: "AI"`. |
| `needs`, `join`, `events`, `resources` | `ALL` wartet auf alle Ablaufkanten, `ANY` auf die erste passende. Neben `SUCCESS`, `FAILURE` und `DONE` vergleicht eine Kante mit `on: "RESULT"` und `equals` den bestätigten Ergebniswert `route`. Ereignisse und Prompt-Quellen bleiben erforderliche Eingaben. Gleichnamige Ressourcen sperren konkurrierende Arbeit auch in anderen Abläufen. |
| `prompt`, `reference`, `promptSources` | Kombiniere feste Anweisungen mit bestätigten Referenzen und Quellen vom Typ `TEXT`, `REFERENCE`, `TEMPLATE` oder `RESULT`. `RESULT` verweist über `step` auf einen Schritt, der auch in einem anderen Zweig oder einer anderen Gruppe liegen kann. |
| `templates`, `variables` | Vorlagen unter stabilen Namen speichern. Eine `TEMPLATE`-Quelle nennt `template` und optional `pipeline` für eine gemeinsame Vorlage in einem anderen Ablauf. Entferne beim Kopieren die fremde Ablaufbindung und füge den Vorlagentext lokal hinzu. Verwende Variablen als `{{name}}` und bestätigte Ergebnisvariablen als `{{schritt.name}}`. |
| `repeat`, `repeatWhile`, `groupRepeats`, `groupRepeatWhile` | Begrenze erfolgreiche Schritt- und Gruppenzyklen auf 1 bis 32 Durchläufe. `repeatWhile` vergleicht den Ergebniswert `route` des Schritts. Die entsprechende Gruppenregel enthält `step` und `equals`. Ein Pfad außerhalb einer wiederholten Gruppe erhält deren Ergebnis nach dem letzten Zyklus. |
| `maxAttempts`, `completion` | Begrenzte Zahl von Versuchen, standardmäßig ein Versuch. `RESPONSE` endet nach einer nachgewiesenen vollständigen Antwort, `RESULT` nach dem bestätigten fachlichen Ausgang. `APPROVAL` erfordert zusätzlich den bestätigten Freigabeschritt. |
| `preferences`, `groupPreferences`, `lockedPreferences` | `{ "model": "...", "effort": "..." }` auf der jeweiligen Ebene. Verbindliche Nutzerregeln haben Vorrang. Bezeichner stammen aus der tatsächlich verfügbaren Auswahl. Einen Fallback genehmigt der Bediener ausdrücklich. |

Bestätigte Ereignisse und Ergebnisquittungen gelten für den jeweiligen Durchlauf. Ein technischer Neuversuch bleibt im selben Durchlauf, verbraucht Budget und wird nach der angezeigten Wartefrist verfügbar. Eine fachliche Nachbesserung lässt sich als eigener Folgepfad modellieren. Bei Pause sperrt das Studio weitere lokale Zustellungen. Ein bereits ausgelöster Chat-Turn wird separat im Zielchat weiter beobachtet.

Eine Position bleibt anhand von Ablaufversion, Schritt, Chatgeneration, Chat-ID und Reservierung identifizierbar. Der neue Chat übernimmt Bindungsdaten, Schritt, Abhängigkeiten, Vorgaben und verbrauchtes Budget. Bestätige im alten Chat die letzte Zustellung und den offenen Checkpoint. Prüfe stabile Adresse und Projektzugehörigkeit im neuen Chat vor der Freigabe. Alte Chat-IDs bleiben abgelöst.

Gesicherte Abläufe enthalten technische Zustände und manuell definierte Prompts. Sichere sie privat. Eine ungeklärte oder aus einer Sicherung übernommene offene Zustellung braucht Rücklesen, bevor Arbeit fortgesetzt wird. Ändere einen aktiven Ablauf an einem bestätigten Schrittübergang. Die Versionsrückstellung behält Ergebnisse und vermeidet die Wiederaktivierung alter Chatbindungen.

Mit **Ablaufvorlage erstellen** übernimmst du Schritte und Abhängigkeiten ohne bisherige Ergebnisse, Projekt- und Chatbindungen. Vergib beim Import eine neue Kennung und trage die bestätigten Projekt-, Chat- und Space-Verweise ein. Eine bestätigte Planänderung verwirft betroffene Reservierungen, deren Zustellung noch nicht begonnen hat. Vorgemerkte Änderungen werden nach Abschluss der betroffenen laufenden Arbeit wirksam.

Die ergänzenden Chat- und Space-Prompts sowie die Zustellprüfung stehen im Repository unter `docs/orchestrator/universal-prompts.md` und `docs/orchestrator/delivery-audit.md`.
