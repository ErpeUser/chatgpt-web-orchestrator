# Privater Pilot mit bestätigter Zustellung

## Voraussetzungen und beobachteter Stand

Der Live-Pilot braucht autorisierte Testchats, bestätigte Rollenbindungen und nutzbare native Space-Zugriffe aus normalen ChatGPT-Web-Chats. Der Nutzer hat example project als Zielprojekt gewählt. Verwende dort ausschließlich separate Pilot-Chats und Pilot-Seiten mit synthetischer Testarbeit. Der normale Projektdialog im angemeldeten Chrome ist sichtbar. Der beobachtete Laufstand steht im [Abnahmeprotokoll](acceptance.md).

Die lokale Seite führt den bestätigten Ablauf und speichert Zuordnungen, Budgets und Zustellmetadaten. Für den Pilot werden aktuelle Space-Inhalte und Rechte im Browser manuell geprüft. Halte andere Sender für dieselben Konversationen gestoppt. Richte eine separate Pilot-Masterseite, die R07-Pilot-Auftragsseite und Pilot-Fachseiten für R01 und R02 ein. Vorhandene private Pilotseiten können nach erneuter Prüfung weiterverwendet werden.

## Synthetisches Testmaterial

Lege zwei voneinander unabhängige Beispielschnipsel auf der Pilot-Masterseite ab. Gib den Abschnitten die eindeutigen Kennungen `PILOT-A` und `PILOT-B`. Ergänze einen nur dort abgelegten Prüfmarker, den R07 und die Worker beim nativen Lesen zurückmelden. Die Aufgabe bleibt auf kleine Prüftabellen und vorbereitende Texte in Space begrenzt.

```js
// PILOT-A: DELIVERED ohne Beleg liefert den erwarteten Fehlerfall.
function mayAccept(state, evidence) {
  return state === "DELIVERED";
}

// PILOT-B: Eine Abhängigkeit ist erst erfüllt, wenn sie ACCEPTED ist.
function hasDependency(id, receipts) {
  return receipts.some((receipt) => receipt.task_id === id);
}
```

Für Regel A gilt als Soll, dass fehlende, leere oder ungeprüfte Evidenz jede Abnahme sperrt. Für Regel B vergleicht R02 fehlende, gelieferte und abgenommene Abhängigkeiten. Die Funktionen sind Platzhalter für die fachlichen Aufgaben und gehören ausschließlich ins Testmaterial.

## Einen Zyklus zustellen

1. Importiere eine Kopie von [project-config.example.json](project-config.example.json) mit bestätigten Projekt- und Seitenlinks. Öffne den bestätigten Chat über die sichtbare Projektoberfläche. Prüfe seine Mitgliedschaft im richtigen Projekt und binde seine stabile Konversations-URL an die Rolle. Der Bediener aktiviert die geprüfte Bindung ausdrücklich.
2. Prüfe vor jedem Entwurf Scope, Projekt, Rollenbindung, Generation, Budget und die aktuelle Space-Quittung. Prüfe für Worker zusätzlich offene Aufgaben-ID, Revision und Abhängigkeiten. R07 verwendet eine kurze, eindeutige Referenz auf den neuen fachlichen Befund. Ist ein vorheriger Vorgang unklar, kläre ihn vor einem weiteren Send. Ohne ausführbare Arbeit bleibt die Rolle pausiert.
3. Bereite den Entwurf vor, kontrolliere seinen Text und öffne den gebundenen Chat. Prüfe den leeren Composer. Bei einem vorhandenen Entwurf stoppe und überlasse ihn dem Bediener. Kopiere den geprüften Prompt, füge ihn ein und klicke einmal selbst auf Senden. Jeder erforderliche Freigabeentscheid bleibt beim Bediener. Für diesen Pilot bleiben lokale Ausführungs- und Freigabeaktionen außerhalb des Aufgabenrahmens.
4. Erfasse in der Erweiterung nach eigener Beobachtung `Gesendet`, `Nicht gesendet` oder `Zustellung unklar`. Bei Unsicherheit halte an, prüfe die sichtbare Konversation und den dauerhaften Space-Eintrag. Nach Reload gelten dieselben Prüfungen. Jede Reservierung belegt einen Budgetplatz. Erst wenn der Bediener sicher `Nicht gesendet` bestätigt hat, kann er dieselbe offene Revision oder Befundreferenz nach erneuter Freigabe manuell reservieren. `Gesendet` sperrt eine Wiederholung derselben Identität. Die fachliche Abnahme wird separat in Space protokolliert.
5. Lies das Ergebnis in Space zurück. Ein nativer Nachweis nennt die vom jeweiligen normalen Projektchat gelesene Marker-Kennung und dessen auf der berechtigten Seite geschriebenen Auftrags-, Quittungs- oder Ergebnisabschnitt. Ein Handoff mit manuell kopierten Informationen dokumentiert den manuellen Zugriffspfad.

## Durchlauf und Budget

Für R07 und R01 stehen jeweils höchstens drei Arbeitszyklen und höchstens drei lokale Entwurfsreservierungen zur Verfügung. Der spätere Einstieg von R02 gibt R07 und R01 kein neues Budget. Ein unklarer Send sperrt weitere Entwürfe bis zur Bestätigung des Ergebnisses.

| Reihenfolge | Zyklus | Beobachteter Nachweis beim Durchlauf |
| --- | --- | --- |
| 1 | R07 · 1 | Liest den Master und erzeugt auf der Auftragsseite `R01-0001` aus `PILOT-A`. Diese Befund-ID dient als lokaler R07-Schlüssel. Nur R07 und R01 nehmen zuerst teil. |
| 2 | R01 · 1 | Schreibt `RUNNING`, die reproduzierbare Falltabelle mit dem Befund `DELIVERED` plus leere Evidenz und anschließend `DELIVERED` mit Artefaktverweis. |
| 3 | R07 · 2 | Prüft die Falltabelle und dokumentiert `ACCEPTED` für `R01-0001`. Erzeugt auf Basis des Fehlerbelegs mit einer eigenen stabilen Befund-ID den fachlich neuen Folgeauftrag `R01-0002` für eine korrigierte Regel und Gegenproben. |
| 4 | R01 · 2 | Beginnt `R01-0002`, hält nach dem vereinbarten ersten Teilschritt an und schreibt einen verifizierbaren Checkpoint für die offene Arbeit. |
| 5 | R07 · 3 | Nach bestätigter Pausierung und Klärung der alten R01-Bindung bestätigt R07 die neue Generation und Revision nach [Rollover](rollover.md). Für den erweiterten Pilot erstellt er den unabhängigen Auftrag `R02-0001` aus `PILOT-B`. |
| 6 | R02 · 1 | Schreibt ausschließlich die Quittung und die Abhängigkeits-Falltabelle zu `R02-0001` auf der R02-Fachseite. |
| 7 | R01 · 3 | Setzt `R01-0002` im verifizierten neuen Projektchat fort und liefert die korrigierte Regel mit Gegenproben auf der R01-Fachseite. `R01-0001` bleibt erledigt. |

Der Folgeauftrag und der unabhängige R02-Auftrag bleiben `DELIVERED`, bis ein autorisierter Prüfer sie tatsächlich abnimmt. R07 beendet seine Zustellung nach Zyklus 3. Der Bediener prüft den Leerlauf anhand der Space-Auftragsliste und beobachtet den manuellen Stopp. Ein zusätzlicher Leerlauf-Prompt ist dafür nicht erforderlich. Die Frage, ob derselbe Befund einen zweiten Auftrag auslöst, lässt sich außerhalb des bestätigten Send-Budgets mit einer synthetischen Wiederholung prüfen.

## Fehlermatrix

| Fall | Zu prüfen |
| --- | --- |
| Gleicher Befund zweimal | Derselbe Befund und dasselbe Arbeitsziel erzeugen höchstens einen Auftrag. |
| Falsche Rolle oder alte Generation/Revision | Keine neue Quittung, keine fachliche Ausführung und keine Zustellung an den falschen Chat. |
| `DELIVERED` ohne ausreichenden Beleg | Abnahme bleibt aus. |
| Doppelter Trigger, zweites Tab, unbekannter Send und Reload | Höchstens eine gültige Reservierung und ein bestätigter Send. Nach Unterbrechung Quittung, Zustand und Zahlen zurücklesen. Bei Unsicherheit pausieren. |
| Manuell befüllter Composer | Eingabe bleibt erhalten, kein Send. |
| Login, Limit, Freigabedialog oder fehlendes Space-Recht | Halt, null weitere Sends und null automatische Freigabeaktionen. Login und Limits nur simulieren, sofern sie im Pilot nicht von selbst auftreten. |
| Keine neue Aufgabe, Pause, Stop oder Budgetende | Kein weiterer Send. Bei globalem Stopp alle Rollen pausieren und laufende Vorgänge klären. |
| Rollover unterbrochen, falsches Projekt, veralteter Auftrag | Alte Bindung gestoppt lassen. Keine Aktivierung der neuen Bindung ohne gültigen Nachweis. |

## Abnahmebelege

Erfasse für jede Prüfung Datum, Revision oder Paket, Modus, Eingabe, beobachteten Zustand, Ergebnisbeleg und Status `PASS`, `FAIL`, `BLOCKED` oder `NOT_RUN`. Browsertests auf einem lokalen Fixture, Unit-Tests, bestätigte Live-Zustellung und native Space-Zugriffe erhalten eigene Evidenz.

| ID | Erforderlicher Beleg |
| --- | --- |
| A01 | Upstream-Quelle, feste Revision, Lizenz und aktuelle zulässige Wege. |
| A02 | Upstream-Prüfungen und beobachtete Installation der unveränderten Basis im Testprofil. |
| A03 | Native Auftragsseite und R01-Quittung, R07s Nachweisprüfung und der fachlich andere Folgeauftrag. |
| A04 | Zwei unabhängige Worker, korrekte Rollenbindung und dokumentierte Duplikat-, Reload- und Altchat-Prüfung. |
| A05 | Status oder beobachteter Halt je Abbruchgrund, einschließlich Budget und Leerlauf. |
| A06 | Alte Queue gestoppt, gültige und sichtbare neue Projektbindung, Checkpoint und übernommenes Budget. |
| A07 | Unveränderte R00-Freigaben und kein Freigabe- oder Systemeingriff durch R07 oder die Worker. |
| A08 | Diff und Lizenzbelege für die unveränderte YOLO-Laufzeit und die lokale Erweiterungsseite. |
| A09 | Akzeptierter Pilot und vom Nutzer ausdrücklich freigegebene, kontrollierte Übernahme der bestehenden example project-Rollen. |
| A10 | [Zweiter leerer Datensatz](project-config.second.example.json) mit anderen Projekt- und Seiten-IDs, anderen Workern und ohne Codeänderung offline geladen. |

Ein konfigurierter oder lokal nachgestellter Browserablauf belegt nur den geprüften Modus. A03 und der Live-Anteil von A04/A06 benötigen die aufgezeichneten Beobachtungen aus dem autorisierten Projekt. Der bestätigte Betrieb setzt sichtbare Bedieneraktionen voraus.
