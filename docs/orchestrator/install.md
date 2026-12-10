# Universal Visual Workflow Studio 0.3.1

Das Studio verbindet normale ChatGPT-Web-Chats zu grafischen Abläufen. Schritte können nacheinander, parallel oder nach ausgewählten Ergebnissen beginnen. Chats und optionale Space-Seiten enthalten den fachlichen Arbeitsstand. Die Erweiterung speichert die nötige Ablaufkonfiguration, begrenzte Ergebnisübergaben, Budgets und Zustellbelege lokal im Browserprofil.

## Installieren

1. Das ZIP `chatgpt-web-orchestrator-0.3.1.zip` entpacken. Aus dem Quellordner erzeugen `npm run package:orchestrator` und `python -B scripts/archive-orchestrator.py` denselben Paketaufbau mit SHA-256-Datei.
2. In Chromium unter `chrome://extensions` oder in Edge unter `edge://extensions` den Entwicklermodus einschalten und **Entpackte Erweiterung laden** wählen. Den Ordner mit `manifest.json` auswählen. Eine schon geladene ältere Fassung über **Neu laden** aktualisieren.
3. **Universal Visual Workflow Studio** über das Erweiterungssymbol oder die Erweiterungsoptionen öffnen. Das Paket benötigt Chromium ab Version 120. Es darf nach Freigabe auf `https://chatgpt.com/*` zugreifen. Seine Automatik wird je Ablauf ausdrücklich gestartet.

## Einen Ablauf ausführen

1. Unter **Neuer Ablauf** die tatsächlich vorgesehenen Chats zuordnen. Weitere Chats lassen sich über ihre dauerhafte Adresse oder die Auswahl bereits geöffneter ChatGPT-Tabs hinzufügen. Bei Projektchats die Projektzuordnung mit angeben.
2. Schritte auf die Arbeitsfläche ziehen und ihre Aufträge im Inspektor eintragen. Normale Verbindungen bestimmen die Ausführungsreihenfolge; die gesonderten Prompt-Verbindungen geben Ergebnisse weiter. Ein Einfügen auf einer Verbindung zeigt zuerst die vorgeschlagene Änderung. Gruppen können verschachtelt, kopiert und aus anderen Abläufen übernommen werden. Kopierte Vorlagen erhalten keine alten Zustellbelege oder Budgets.
3. Im Inspektor Quellen, Bedingungen, Wiederholungen und gewünschtes Modell/Thinking einstellen. Ein Generator ist ein gewöhnlicher vorausgehender Schritt; sein Ergebnis kann als Auftrag in mehreren anderen Chats verwendet werden. **Ausführung** kann für Ablauf, Gruppe, Chat und Schritt automatisch oder manuell sein. Die engere Vorgabe hat Vorrang.
4. Speichern und **Automatik starten** wählen. Der Runner reserviert nur bereite automatische Schritte innerhalb der freigegebenen Budgets und Parallelitätsgrenzen. **Schritt starten** führt gezielt den ausgewählten Schritt aus, auch wenn dieser manuell vorgesehen ist. Bewusst pausierte Chats und Gruppen bleiben pausiert.
5. Unter **Automatik-Einstellungen** lassen sich der Chatwechsel mit geprüftem Checkpoint und ein Chat für automatische Planvorschläge auswählen. Ohne ausgewählten Chat werden keine KI-Planvorschläge angewendet. Ein ausgewählter Supervisor darf keine Rechte oder Budgets erweitern und manuelle Schritte nicht automatisch schalten. Änderungen an laufender Arbeit werden nötigenfalls bis zur sicheren Grenze vorgemerkt.

Modell und Thinking werden vor jeder verwalteten Nachricht über die sichtbaren Bedienelemente gelesen, gegebenenfalls angepasst und erneut geprüft. Fehlt ein eindeutig belegbarer Wert, wird nicht gesendet. Eine konfigurierte Alternative gilt nur bei nachweislich fehlender bevorzugter Option. Eigene Entwürfe im Chat bleiben erhalten.

## Ergebnisse, Pausen und Chatwechsel

Die Automatik hängt eine kurze Rückmeldeanweisung an den Auftrag. Eine passende sichtbare Nutzernachricht belegt die Zustellung. Ein vollständiger Rückmeldeblock ordnet das berichtete Ergebnis seinem Auftrag zu. Eine Erfolgsmeldung des Modells ist keine unabhängige fachliche Prüfung. Für prüfpflichtige Aufgaben einen Review-Schritt oder die menschliche Ergebnisfreigabe verwenden; die Automatik ersetzt diese Freigabe nicht.

Die Übersicht zeigt beobachtete Aktivität, unklare oder veraltete Beobachtungen und konkrete Blocker. **Automatik pausieren** sperrt weitere automatische Nachrichten des Ablaufs. Die Bereichssteuerung kann einzelne Chats und Gruppen pausieren oder stoppen. Bereits in ChatGPT laufende Antworten werden dadurch nicht abgebrochen. Entwurfs-Undo verändert keine bereits gesendeten Nachrichten oder Ergebnisse.

Unklare Zustellungen werden nach Neustart anhand der ursprünglichen Nachricht abgeglichen und nicht blind wiederholt. Ein sicher beobachteter Stillstand kann höchstens zwei Reloads auslösen; jeder Reload wird vor einer Eskalation erneut beobachtet. Sichtbares Denken oder Generieren löst keinen Reload aus. Login, Plattformlimits und nicht unterstützte Oberflächen bleiben konkrete Blocker.

Ein automatischer Ersatzchat benötigt einen zum aktuellen Auftrag gehörenden Checkpoint oder eine ausdrücklich konfigurierte Arbeitsreferenz sowie Budget für Übergabe und Fortsetzung. Die Erweiterung öffnet das zugeordnete Projekt, sendet eine neutrale Übergabe und bindet erst nach bestätigter Zustellung eine neue dauerhafte Chatadresse im selben Projekt. Ist die Projektidentität nicht belegbar, bleibt die Übergabe blockiert. Die logische Rolle bleibt gleich. Die Umsetzung nutzt sichtbare Oberflächen und ist von deren tatsächlicher Darstellung abhängig.

## Sicherung und manuelle Bedienung

Unter **Import, Export und Diagnose** können Vorlagen und Arbeitsstände exportiert werden. Wiederhergestellte Abläufe beginnen pausiert; zuerst offene und unbekannte Zustellungen klären. Der manuelle Weg über reservierten Entwurf, sichtbaren Modellabgleich, Kopieren und dokumentierte Zustellung bleibt vorhanden. Der Klick auf das Erweiterungssymbol im genau gebundenen Chat startet dafür den vorhandenen Picker.

[Referenz für Abläufe](workflows.md) · [Vorlage](workflow.example.json) · [Picker-Herkunft](picker-provenance.md) · [Betriebsgrenzen](permissions.md) · [Wiederverwendete Quellen](source-audit.md).

## Prüfstand dieser Version

Node-Prüfungen laufen mit `npm test`; `npm run gate:orchestrator` prüft zusätzlich den exakten Paketinhalt und die 172 Abnahmezeilen. Ein offener Browser- oder Live-Nachweis bleibt dabei offen. `--report` erzeugt einen Bericht, ohne eine unvollständige Abnahme als vollständig zu erklären.

Für Version 0.3.1 konnten der installierte Browserlauf, eine authentifizierte ChatGPT-/Space-Ausführung und ein Dauerlauf nicht verifiziert werden: Chromium beendete sich auf dem verfügbaren Gerät vor einer Debug-Verbindung; der Browserdownload in der separaten Testumgebung antwortete mit HTTP 403. Vorhandene Browser-Fixtures sind deshalb keine bestandenen Live-Nachweise dieser Version. Ein schlafender oder ausgeschalteter Rechner führt keine Browserarbeit aus.
