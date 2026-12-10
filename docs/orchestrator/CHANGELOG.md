# Änderungen am Orchestrator

## 0.2.1 · 09.12.2026

- Veraltete ungesendete Entwürfe werden beim bestätigten Planwechsel erkannt und verworfen. Laufende Zustellungen bleiben zur Klärung erhalten.
- Vollständig beobachtete Chatantworten, fachliche Ergebnisse und Freigaben können als getrennte Abschlusskriterien dienen. Späte Beobachtungen aus einer früheren Zustellphase werden abgewiesen.
- Das Control Center zeigt technische Zustände, Wiederanlaufhinweise und bestätigte Zähler. Vorlagen lassen sich ohne bisherige Bindungen und Ergebnisse wiederverwenden.
- Sicherungen ohne notwendige Zustellbelege werden abgewiesen. Das Release-Gate kontrolliert 172 Einzelprüfungen, das aktuelle Archiv, den installierten Chromium-Lauf und die Node-Regressionssuite.

## 0.2.0 · 08.12.2026

- Universelles Control Center mit unabhängigen Chatgruppen, geprüften Planversionen, Bedingungen, Ereignissen, offenen Freigaben und konfigurierbarem Budget.
- Separate bestätigte Zustellung, fachliche Quittung und Fehlerpfad. Laufende Arbeit und aktuelle Checkpoints werden bei Planänderung, Rückstellung und Neustart erhalten.
- Frische Modell- und Thinking-Prüfung vor der lokalen Clipboard-Freigabe. Die wiederverwendete native Pickerlogik ist in isoliertem Chromium getestet. Die Live-Erweiterung arbeitet mit bestätigter Zustellung und ohne Hostzugriff.
- Ausführung und Planvorlagen können technisch gesichert und wiederhergestellt werden. Offene Vorgänge brauchen nach Restore eine ausdrückliche Klärung.

## 0.1.1 · 08.12.2026

- Projektchat-Adressen mit lesbarem Projektnamen anhand ihrer unveränderlichen Projekt- und Gesprächs-ID zuordnen. Fremde Projekte oder Chat-IDs werden weiterhin abgewiesen.
- Die beim ersten Senden kurz angezeigte Adresse `local-chatgpt` sperren und erst die dauerhafte Konversation binden.

## 0.1.0 · 08.12.2026

- Lokale Chromium-Erweiterung für mehrere Projekte und bestätigte Rollenbindungen. Zustellversuche und Budgets bleiben bei Neuladen und Neustart erhalten.
- Getrennte Supervisor- und Worker-Entwürfe mit Space-Referenzen. Ein Zustellversuch wird vor Anzeige reserviert und erst nach eindeutiger Rückmeldung geklärt. Es gibt Einzelpause, Gesamtpause und Stopp.
- Bestätigte Übergabe eines offenen Auftrags in die nächste Generation mit zusätzlicher Revision, bestehendem Budget und dauerhaftem Verweis auf den letzten Checkpoint.
- Wiederverwendung des MIT-lizenzierten YOLO-Quellstands für Chat-IDs, Budgetprüfung und lokalen Speicher. Die unveränderte YOLO-Laufzeit bleibt als separat packbare Vergleichsbasis erhalten. Zwei Upstream-Tests wurden unter Windows portabel gemacht.
