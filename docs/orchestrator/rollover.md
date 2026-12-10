# Einen Rollenchat im selben Projekt wechseln

Verwende einen verifizierten Checkpoint aus Space und die sichtbare Projektfunktion. Der lokale Fortsetzungsentwurf stellt Projekt-, Rollen- und Auftragsdaten zusammen. Ein YOLO-Briefing übergibt Anweisungen. Die Projektmitgliedschaft des neuen Chats bestätigt der Bediener.

1. Pausiere die alte Rolle und halte ihren bisherigen Zustellweg an. Lies die letzte Quittung und den kurzen Checkpoint in Space zurück. Bei unklarer letzter Zustellung oder unbekanntem Ergebnis kläre den letzten sicheren Schritt. Solange dieser Zustand offen ist, bleibt der Wechsel pausiert.
2. Prüfe Freigaben, Restbudget und die alte Bindung. Für einen offenen Auftrag bestätigt R07 im Space-Rollenregister eine um eins höhere Generation und Revision mit derselben Aufgaben-ID. Markiere die frühere Revision sichtbar als abgelöst. Bei `DELIVERED` steht die Evidenzprüfung aus. Bei `ACCEPTED` entfällt eine erneute Ausführung.
3. Öffne die bestätigte Projektseite und nutze die sichtbare Projektfunktion für einen neuen Chat. Prüfe dieselbe Projektmitgliedschaft und die stabile, eindeutig zugeordnete Konversations-URL. Fehlt vor dem ersten Send eine stabile URL, pausiere und kläre mit dem Bediener einen ausdrücklich bestätigten Einrichtungsweg. Die alte Bindung bleibt gestoppt.
4. Öffne in der lokalen Seite **In einen neuen Projektchat wechseln**. Übernimm aus Space die Metadaten des alten, verifizierten Checkpoints. Prüfe unter **Fortsetzungsentwurf prüfen** Rolle, Projekt, Seitenlinks, neue Generation und gegebenenfalls offene Aufgaben-ID und neue Revision. Bestätige die R07-Entscheidung und die sichtbare Projektzugehörigkeit, trage die neue URL ein und verwende **An neuen Chat binden**. Die neue Bindung bleibt pausiert.
5. Prüfe den leeren Composer, die aktuelle Space-Quittung, den offenen nächsten Schritt und das verbleibende Budget. Aktiviere die neue Rolle ausdrücklich. Bereite für die von R07 neu veröffentlichte offene Revision den Zustellentwurf vor und stelle ihn im gebundenen Projektchat selbst zu. Erfasse das beobachtete Zustellergebnis. Der alte Chat bleibt gestoppt. Ein neuer Chat setzt weder das Budget noch die Freigaben zurück.

## Lokale Checkpoint-Eingabe

Übernimm nur diese Metadaten aus dem zuletzt verifizierten Checkpoint. Der ausführliche Arbeitsstand verbleibt auf der Fachseite. Die Links sind synthetische Beispiele.

```json
{
  "project_url": "https://chatgpt.com/g/g-p-00000000000000000000000000000001/project",
  "role": "R01",
  "generation": 1,
  "task_id": "R01-0002",
  "revision": 1,
  "state": "RUNNING",
  "page_url": "https://chatgpt.com/space/page_00000000000000000000000000000013"
}
```

Nach einem abgebrochenen Wechsel prüfe zuerst das R07-Register und die lokale Bindung. Ist die alte Revision bereits abgelöst, bestätige den ausstehenden neuen Chat oder bleibe pausiert. Aktiviere die alte Bindung nur, wenn sie noch aktuell und lediglich pausiert ist und R07 die bisherige Generation weiterhin autorisiert. Eine bereits abgelöste Bindung bleibt gestoppt. Bei falschem Projekt, manuellem Entwurf oder veralteter Generation bleibt die Zustellung gestoppt und der vorhandene Chat erhalten.

Der Live-Nachweis umfasst das beobachtete Stoppen des alten Chats, die bestätigten Projekt- und Konversationsdaten, die zugehörigen Checkpoint-Versionen, vorheriges und verbleibendes Budget sowie die zurückgelesene Fortsetzung auf der richtigen Fachseite. Ein lokal geprüfter Entwurf allein belegt dessen Daten und Text.
