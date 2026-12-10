# Arbeitsanweisungen für universelle Abläufe

Ersetze Platzhalter durch bestätigte Links und Auftragsdaten. Bei KI-gesteuerten Schritten verwaltet Space die fachlichen Anweisungen, Nachweise und Freigaben. Der Ablaufplan enthält Chatbindungen, Reihenfolge, Ereignisse und Grenzen. Die Bedienperson prüft Pläne, Änderungen und Zustellungen. Ein manueller Ablauf kann vollständig ohne Space und Supervisor laufen.

## Einen Ablauf entwerfen oder ändern

```text
Lies das Projektziel, die aktuelle Anweisung und die letzte bestätigte Änderung auf [Space-Link].
Entwirf den kleinsten sinnvollen Ablauf für die bereits freigegebenen Chats. Gib einen
vollständigen technischen JSON-Plan und höchstens fünf Zeilen Änderungsübersicht aus.
Behalte IDs, bestehende Bindungen, Budgets, Berechtigungen und verbindliche Modelleinstellungen bei.
Lass unabhängige Schritte parallel laufen. Setze Abhängigkeiten und Ergebnisgates, wenn sie
den nächsten Schritt tatsächlich bestimmen. Verwende spezifische Ereignisse und begrenzte Versuche.
Verweise aus KI-Schritten auf den autorisierten Arbeitsstand in Space. Gib für Änderungen an,
welche laufenden Schritte betroffen sind und ab welchem Checkpoint sie sicher angewendet werden können.
Dokumentiere fachliche Strategieänderungen in Space. Wenn sich die technische Reihenfolge dabei
erhält, genügen diese Änderungen in Space. Der Vorschlag bleibt bis zur Bedienerbestätigung inaktiv.
```

Ein manuelles Beispiel verwendet `source: "MANUAL"` und einen festen `prompt`. Ein KI-gesteuerter Schritt verwendet `source: "AI"` und `reference` zur aktuellen Anweisung in Space. Dieser synthetische Hybrid verbindet beide. Ersetze die Platzhalteradressen vor dem Einsatz durch stabile, geprüfte URLs. Bei einem Projekt kannst du `projectUrl` mit seiner bestätigten Projektadresse und projektgebundene Chats ergänzen. [Ausführbare Beispiele für Parallelität, Ereignisse und Fehlerabhängigkeiten](../../tests/orchestrator-pipeline.test.js)

```json
{
  "id": "review-demo",
  "concurrency": 2,
  "agents": [
    { "id": "prepare", "name": "Entwurf", "url": "https://chatgpt.com/c/example-prepare", "budget": 2 },
    { "id": "review", "name": "Prüfung", "url": "https://chatgpt.com/c/example-review", "budget": 2 }
  ],
  "steps": [
    { "id": "draft", "agent": "prepare", "source": "MANUAL", "prompt": "Erstelle einen kurzen Vorschlag." },
    {
      "id": "check", "agent": "review", "source": "AI", "completion": "APPROVAL",
      "reference": "https://chatgpt.com/space/page_example_review", "needs": [{ "step": "draft", "on": "SUCCESS" }],
      "events": ["draft-accessible"], "maxAttempts": 1
    }
  ]
}
```

## Einen einzelnen Schritt bearbeiten

```text
Du verantwortest [Schritt, Aufgaben-ID und Revision] in [Rolle und Generation]. Prüfe die letzte
Quittung, offene Voraussetzungen, Freigaben und verbleibende Versuche. Verwende vorhandene Belege
und beginne nur mit eindeutig bestätigter Arbeit. Bearbeite sinnvolle Teilschritte innerhalb des
genehmigten Rahmens selbstständig. Bei unklarer Zustellung, falscher Zuordnung, fehlender Freigabe
oder einem Plattformlimit halte den betroffenen Schritt an und nenne die fehlende Beobachtung.
Liefere den prüfbaren Nachweis mit Soll und Ist. Hinterlege auf der autorisierten Seite eine kurze
Änderungsnotiz mit Ergebnis, Beleg, Restarbeit und nächstem zulässigem Schritt. Lies sie zurück.
Kläre ausstehende Abnahme mit der zuständigen Stelle. Halte an, wenn die Kriterien erfüllt sind,
das Budget endet oder keine sinnvolle autorisierte Restarbeit vorliegt.
```

`SENT`, `NOT_SENT` und `UNKNOWN` dokumentieren die Zustellung. `DELIVERED` in Space bezeichnet eine vorgelegte fachliche Lieferung. `ACCEPTED` entsteht aus einer Prüfung gegen die Kriterien der aktuellen Revision. Bei `completion: "APPROVAL"` dokumentiert die Bedienperson zuerst den Freigabestatus und schließt erst nach dem tatsächlichen Freigabenachweis erfolgreich ab. `needs` mit `SUCCESS`, `FAILURE` oder `DONE` beziehen sich auf bestätigte Ergebnisse. Ein erforderliches `event` bestätigt die konkrete Voraussetzung, etwa den lesbaren Zugriff auf ein Artefakt.

## Zwischenstand und Chatwechsel

```text
Schreibe den Zwischenstand für den nächsten Chat in [autorisierte Space-Seite]. Nenne Aufgabe,
Revision, Rolle, Generation, aktuellen Ausführungsschritt, verbleibende Abhängigkeiten und letzte
sichere Aktion. Füge Nachweislinks, ausstehende Freigaben, Restbudget und genau einen nächsten
zulässigen Schritt hinzu. Lege nur Änderungen seit dem letzten bestätigten Stand ab und lies den
Checkpoint zurück. Bei unklarer Zustellung bleibt die Wiederaufnahme bis zur Klärung pausiert.
```

Die Bedienperson bestätigt die gestoppte Altbindung, den gelesenen Checkpoint und die stabile neue Adresse. Bei Projektbetrieb prüft sie sichtbar dieselbe Projektzugehörigkeit. Der nächste Chat erhält Checkpoint- und Auftragsreferenzen. [Persistence-Skill](../../.agents/skills/project-chat-persistence/SKILL.md) · [Bestätigter Chatwechsel](rollover.md)

## Strategische Koordination und unabhängige Prüfung

```text
Lies neue Befunde und vorhandene Quittungen seit der letzten Prüfung. Akzeptiere Arbeit erst nach
Belegprüfung. Leite pro tatsächlich offenem Befund eine konkrete Aktion ab und kennzeichne ihre
stabile Referenz, ihren Nutzen und ihre Abnahmekriterien. Lass bestätigte unabhängige Schritte
weiterlaufen. Bei belegter Wiederholung desselben Blockers oder Stagnation prüfe den nächsten
Ansatz. Falls die Ursache ungeklärt bleibt, schlage einmalig eine unabhängige Prozessprüfung vor.
```

Für die Prozessprüfung erhält ein eigener, bereits autorisierter Chat die relevante Änderungsnotiz und konkrete Befunde. Er liefert eine wahrscheinliche Ursache, eine begrenzte Änderung und einen beobachtbaren Erfolgstest. Der Nutzer entscheidet über die Änderung. Sobald dieser Test den Blocker klärt oder keine sinnvolle Maßnahme verbleibt, ist die Prüfung beendet. Im example-project pilot koordiniert R07, R01–R06 liefern und R00 integriert und testet im genehmigten Rahmen. [example project-Rollenprompts](prompts.md)
