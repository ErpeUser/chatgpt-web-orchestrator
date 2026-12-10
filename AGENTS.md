# Agentenanweisungen – Universal Visual Workflow Studio

Gilt für Entwicklungsarbeiten in diesem Repository, nicht als Auftrag, bei jeder Anfrage ungefragt Produktcode zu ändern.

## Einstieg und verbindliche Referenzen

Lies vor Planung, Implementierung, Review und Wiederaufnahme den aktuellen Repository-Stand. Bei einem Gesamtauftrag lies Vision, Plan und alle zugehörigen Issues vollständig; bei einzelnen Tickets die relevanten Abschnitte und verlinkten Befunde:

- [PROJECT_VISION.md](PROJECT_VISION.md): verbindlicher funktionaler Soll-Zustand (alle 20 Abschnitte und bestätigten Brainstorming-Entscheidungen).
- [Implementierungsplan](docs/superpowers/plans/2026-12-10-universal-visual-workflow-studio.md): 13 bestehende Tasks, Schnittstellen, Tests, Abdeckung und Ausführungshandoff; bevorzugt weiterverwenden und gezielt aktualisieren.
- [GitHub Issues](https://github.com/ErpeUser/chatgpt-web-orchestrator/issues): operative Aufgabenliste; Studio-Tasks 1–13 sind ursprünglich als #6–#18 angelegt. Lies aktuellen Status, Abhängigkeiten, Checklisten, Kommentare und verlinkte PRs/Commits. Historische Commit-Links sind Baseline, nicht der aktuelle Stand.
- [Ist-Stand 0.3.1](docs/orchestrator/studio-implementation-0.3.1.md), [Abnahmekatalog](docs/orchestrator/universal-acceptance.md), [Quellenprüfung](docs/orchestrator/source-audit.md), [Picker-Herkunft](docs/orchestrator/picker-provenance.md), [Exporter-Referenz](references/chatgpt-exporter/README.md): bestehende Analysen, Nachweise, Grenzen, Lizenzen und Wiederverwendung; nur bei betroffenen Bereichen vertiefen. Alte Testergebnisse nicht als aktuelle Nachweise verwenden.
- [Berechtigungen](docs/orchestrator/permissions.md) und relevante vorhandene Repo-Skills in `.agents/skills/`: bei Arbeiten an ChatGPT-Integration, Zustimmungen, Space und Recovery lesen. `project-chat-persistence` nur bei passender rollenbasierter Space-/Checkpoint-Aufgabe einsetzen, nicht als feste Produkt-Agentenlogik.

Bei Widerspruch bestimmt die Projektvision den Produktumfang, der aktuelle Plan die geplante Umsetzung, GitHub Issues den Arbeitsstatus und der tatsächliche Code mit aktuellen Tests den belegten Ist-Stand. Begründete technische Plananpassungen sind erlaubt; Produktanforderungen nicht eigenmächtig erweitern oder streichen. Aktualisiere die betroffenen Referenzen gezielt und erhalte die vorhandenen Ergebnisse.

## Skills und Ausführung

Ermittle die tatsächlich verfügbaren Skills und ihre Auslöser; lade passende Anleitungen vor der jeweiligen Arbeit, statt nur Namen zu nennen. Skills und Subagenten sind Entwicklungswerkzeuge, keine zusätzlichen Produktfunktionen. Nutze Ponytail Full für Entwicklungsentscheidungen: einfachste vollständige Lösung, Wiederverwendung, Konsolidierung, kein unnötiger Code.

| Anlass | Skills / Verfahren |
|---|---|
| Relevante Wissenslücke, neue Abhängigkeit | `search-first`, `research` |
| Architektur, Schnittstellen, gezielte Konsolidierung | `improve-codebase-architecture`, `codebase-design`; `brainstorming` nur für offene Designentscheidungen |
| Fehlende oder nachweislich überholte Planung | `writing-plans`: bestehenden Plan ändern, keinen parallelen Plan anlegen |
| Neue konkrete Arbeitslücke oder zu großes Issue | `to-tickets`: bestehende Issues zuerst suchen; notwendige kleine, testbare Slices mit Blockern erstellen oder bestehendes Issue aktualisieren |
| Fehler, Implementierung, Review | `diagnosing-bugs`, `tdd`, `implement`, `code-review`, `receiving-code-review` nach Bedarf |
| Isolierung, unabhängige Analyse, Integration | `using-git-worktrees`, `dispatching-parallel-agents`, `subagent-driven-development`, `finishing-a-development-branch` |
| Wiederkehrendes, allgemeines Prozessproblem | `writing-skills` nur wenn ein neuer oder geänderter wiederverwendbarer Skill tatsächlich nötig ist; gemäß Skill-Anleitung mit Baseline- und unabhängigen Anwendungstests prüfen. Projektspezifische Regeln gehören hierher, nicht in einen neuen Skill. |
| Jede Fertigmeldung / Integration | `verification-before-completion`: aktuelle Nachweise und Exitcodes |

Bestätigte Ausführung für die 13 Tasks: **Subagent-driven** in isoliertem Arbeitsbranch. Ein frischer Implementierer und ein unabhängiger Reviewer pro Task; beide bekommen den konkreten Issue-/Task-Kontext, die relevanten Vision-Abschnitte, Schnittstellen, Grenzen und Testkriterien. Reviewer prüfen Spezifikation und Codequalität. Unabhängige Analysen können parallel laufen; keine konkurrierenden Änderungen am selben Code. Nutze das kleinste geeignete Modell/Thinking für mechanische Aufgaben, stärkere Modelle für Architektur, schwierige Fehler, Races, Sicherheit und Gesamtbranch-Review. Verfügbarkeit und Eignung entscheiden, nicht eine starre Agentenzahl. Fehlende echte Subagenten oder Skills ehrlich kennzeichnen; geeignete autorisierte Arbeit fortsetzen, aber keine Einzelagentenprüfung als unabhängigen Review ausgeben.

## Arbeitszyklus pro Issue

1. Nächstes offenes, nicht blockiertes Issue anhand echter Abhängigkeiten wählen; Code, bisherige Befunde und bereits vorhandene Umsetzung prüfen. Vorhandenes Issue wiederverwenden, nicht duplizieren.
2. Relevanten Plan-Task und Abnahmekriterien abgleichen; offene Lücken mit Belegen im betroffenen Issue und bei Bedarf minimal im Plan erfassen. Nur neue, notwendige Arbeit mit `to-tickets` als eigenes Issue anlegen, mit bestehenden Labels, Vision-/Plan-Verweis, Checkliste und echten Blockern. Keine neue Produktanforderung erfinden.
3. Implementieren, zielgerichtete Tests ausführen, Fehler korrigieren, Spec-/Code-Review durchführen. Ein überprüfbarer Commit pro Arbeitspaket; Issue im Commit/PR referenzieren. Testbefehle, Exitcodes, Commit/PR und begründete Abweichungen im Issue/PR festhalten. Nur tatsächlich erfüllte Kriterien markieren; Issue erst bei erfüllter Abnahme schließen.
4. Plan-Checkboxen, Issue-Status und zentrale Abnahmematrix konsistent halten, ohne parallele Fortschrittsberichte. Technische Entscheidungen einmal dokumentieren und verlinken. Bei Unterbrechung letzten geprüften Commit, offene Kriterien, Tests, Blocker und nächstes ausführbares Issue im bestehenden Issue/PR bzw. SDD-Ledger hinterlassen; bei Wiederaufnahme zuerst diese Belege lesen.
5. Nächstes freies Issue bearbeiten. Abschluss erst nach Vision-Abgleich, aktueller automatisierter Gesamtprüfung, Gesamtbranch-Review, konsolidierter Dokumentation und sicherer autorisierter Integration. Fehlende Live-Browserprüfung getrennt von Code-/Integrationstests kennzeichnen. Branches erst nach Nachweis und autorisierter sicherer Konsolidierung entfernen.

**Grundsatz:** Vision → Plan → Issue → Code/Tests → Review/Commit → nachgewiesener Status. Eine gemeinsame Arbeitskette, keine doppelten Pläne, Tickets oder Skill-Systeme.
