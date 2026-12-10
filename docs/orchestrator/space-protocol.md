# Aufträge und Checkpoints in Space

Space ist die fachliche Datenquelle. R07 veröffentlicht Aufträge und protokolliert Abnahme und Ablösung auf der zentralen Auftragsseite. R01–R06 schreiben Claims, Ergebnisse und Checkpoints jeweils auf ihrer eigenen Fachseite. R00 dokumentiert Integration, autorisierte Tests und Befunde auf der Masterseite. Die lokale Erweiterungsseite verwaltet bestätigte Projekt- und Chat-Zuordnungen, Versionen, Budgets und Zustellmetadaten. Sie hat nur die Browserberechtigung für lokalen Erweiterungsspeicher. Links öffnet der Bediener, Space-Inhalte prüfen die Chats über den nativen Zugriff. Die Erweiterung greift weder auf ChatGPT-Seiten noch auf das Netzwerk zu und löst keine Zustellung oder Freigabe aus.

## Projekt und Rolle

Die beiden Beispielkonfigurationen enthalten synthetische Links zum Offline-Prüfen. Ersetze in einer Kopie die URLs durch bestätigte Links eines autorisierten Projekts und seiner privaten Space-Seiten. Der Browserbetrieb erfordert eine sichtbar bestätigte Projektmitgliedschaft und genau einen stabilen Chat pro aktiver Rolle und Generation. Importiere keine Zugangsdaten, Gesprächsinhalte oder fachlichen Belege.

| Feld | Inhalt |
| --- | --- |
| `label` | Optionaler lokaler Projektname. |
| `project_url` | Expliziter HTTPS-Link zum ChatGPT-Projekt. |
| `supervisor_page_url`, `master_page_url` | Explizite HTTPS-Links zur R07-Auftragsseite und zur R00-Masterseite. |
| `roles[]` | `role`, `page_url`, `generation` und `scope`. R07 und R00 nutzen die jeweilige Projektseite, Worker getrennte Fachseiten. |
| `conversation_url` je Rolle | Optional. Für den ersten Import `null` oder weglassen. Der Bediener bindet die sichtbare, stabile URL erst nach Prüfung. |
| `budget` je Rolle | Genehmigte ganze Zahl von 1 bis 3. Bei fehlender Angabe gelten 3. Jede Entwurfsreservierung zählt, auch bei späterer Bestätigung als nicht gesendet. Der Laufzustand beginnt pausiert. |

R07 hat den Scope `SUPERVISE`, R01–R06 `PREPARE_ONLY`, R00 `INTEGRATE_ONLY`. Der Scope allein erteilt keine lokale Testberechtigung. R00 darf ausschließlich bereits autorisierte Tests ausführen.

## Auftrag und Quittung

Für Auftrags- und Quittungsblöcke legt die bestätigte Page-Zuordnung das Projekt fest. Projekt-ID, Rolle, Generation, Aufgaben-ID und Revision bilden zusammen die Identität. Der Checkpoint enthält zusätzlich den bestätigten Projektlink, damit die Übergabe auch außerhalb des bisherigen Chats eindeutig bleibt.

Auftrag für das synthetische Pilotbeispiel. Er wird erst nach Bestätigung im Pilotprojekt veröffentlicht.

```json
{
  "task_id": "R01-0001",
  "role": "R01",
  "generation": 1,
  "revision": 1,
  "basis": ["Pilotmaster, Prüfregel A, Befund-ID PILOT-A"],
  "objective": "Die Abnahmeregel auf fehlende Evidenz prüfen.",
  "deliverables": ["Falltabelle mit Eingaben, Ist- und Soll-Ergebnissen"],
  "acceptance": ["Der Fall DELIVERED ohne Evidenz zeigt das Ist-Ergebnis und das erwartete Ergebnis."],
  "dependencies": [],
  "mode": "PREPARE_ONLY",
  "supersedes": null
}
```

Beispiel für die fachliche Quittung. Ein echter Eintrag verweist auf einen tatsächlich überprüfbaren Artefaktabschnitt.

```json
{
  "task_id": "R01-0001",
  "role": "R01",
  "generation": 1,
  "revision": 1,
  "state": "DELIVERED",
  "evidence": ["R01-Fachseite, Falltabelle zu R01-0001"],
  "remaining": [],
  "blocker": null,
  "next_step": "R07 verifiziert die Falltabelle anhand der Prüfregel."
}
```

1. **Veröffentlichen.** R07 liest die Aufgaben, passenden Quittungen und neuen Befunde nativ. Er verknüpft jeden neuen Auftrag mit einer stabilen Befund-ID oder einem konkreten Artefaktabschnitt. Ein gleicher Befund mit gleichem Arbeitsziel erzeugt keinen weiteren Auftrag. Ein bestätigter Beleg wird referenziert. Aufgaben-IDs bleiben pro Projekt eindeutig.
2. **Claim.** Vor dem Start prüft der Worker Projekt, Rolle, Generation, Revision, Abhängigkeiten und eigene letzte Quittung. Ein einzelner ausführbarer Auftrag kann auf der Fachseite als `RUNNING` quittiert werden. Bei fremdem oder veraltetem Auftrag, konkurrierendem Claim oder unklarer letzter Zustellung pausiert die Rolle. Bei fehlender neuer Arbeit meldet sie `IDLE`.
3. **Lieferung.** Die Fachseite enthält `DELIVERED` mit überprüfbarem Artefakt oder `BLOCKED` mit konkreter externer Voraussetzung. Der Bediener liest den Eintrag zurück, bevor er eine weitere Zustellung erwägt.
4. **Abnahme.** R07 oder R00 prüft die aktuellen Nachweise anhand der Akzeptanzkriterien. Nur eine erfolgreiche Prüfung führt zu `ACCEPTED`. Eine lokale Bestätigung der Zustellung gilt ausschließlich für den Send. `DELIVERED` bleibt bis zur fachlichen Entscheidung bestehen.
5. **Änderung.** Änderungen vor Arbeitsbeginn erhalten eine höhere Revision. Eine Übergabe unterbricht einen laufenden Auftrag nur nach den [Rollover-Schritten](rollover.md). Ein neuer fachlicher Auftrag erhält eine neue ID. Bei Ablösung bleibt die frühere Revision sichtbar als `SUPERSEDED`.

`OPEN` ist ein veröffentlichter Auftrag. `IDLE` bezeichnet die Rolle ohne offene Zuweisung. Bei einem zugewiesenen Auftrag mit konkreter fehlender Voraussetzung bleibt der Auftrag `BLOCKED` und die Rolle `PAUSED`. `ROLLOVER_REQUIRED` ist ein Laufzustand. Bietet der native Zugriff eine Konfliktprüfung, nutze sie beim Schreiben. Sonst erfolgen Schreibvorgänge nacheinander in getrennten Bereichen. Bei konkurrierenden Claims ist eine manuelle Klärung erforderlich.

## Checkpoint

Nach einem Arbeitsabschnitt schreibt die Rolle eine kurze Wiederaufnahme-Notiz in Space mit Projekt, Rolle und Generation, letzter erledigter ID, offenem Auftrag und Revision, letzter sicherer Aktion, Artefaktverweisen, Blocker, nächstem Schritt, Freigaben und verbleibendem Budget. Beim [Rollover](rollover.md) werden nur die für den Entwurf benötigten Metadaten lokal übernommen. Gesprächshistorie und Artefaktinhalte bleiben außerhalb des lokalen Werkzeugs.

Der generische [Persistence-Skill](../../.agents/skills/project-chat-persistence/SKILL.md) enthält den Prüfablauf für Checkpoint, unklare Zustellung und Wiederaufnahme.
