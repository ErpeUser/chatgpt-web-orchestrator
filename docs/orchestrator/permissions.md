# Betriebsgrenzen und Zugriff in Version 0.3.1

Stand 09.12.2026. Diese Datei beschreibt die tatsächliche technische Ausführung. Sie ist kein Nachweis einer Freigabe durch OpenAI oder die Organisation des verwendeten Kontos. Frühere Beschreibungen eines ausschließlich manuellen Pakets gelten für diese Version nicht mehr.

## Zugriff der Erweiterung

Das Manifest erlaubt `storage`, `activeTab`, `scripting` und `alarms` sowie den einzigen Host `https://chatgpt.com/*`. Es gibt keine externen Verbindungen, keine allgemeinen Hostrechte und keinen Zugriff auf Cookies oder Session-Tokens. Das Paket enthält keinen zweiten Queue-Runner aus einer anderen Erweiterung.

Nach **Automatik starten** darf der Runner in den konfigurierten Chats den sichtbaren Zustand und die Modell-/Thinking-Auswahl prüfen, den eigenen reservierten Auftrag in ein leeres Eingabefeld schreiben, über den sichtbaren Sendeknopf senden und die zugehörige sichtbare Antwort für Folgeaufträge lesen. Er persistiert Zustellabsichten vor dem möglichen Senden. Unbekannte Zustellungen werden anhand der ursprünglichen Nachricht geklärt. Ein nicht leerer manueller Entwurf oder ein Freigabedialog blockiert die Aktion.

Ein konfigurierter Chatwechsel verwendet die sichtbare Oberfläche des ausdrücklich zugeordneten Projekts. Die neue Chatadresse muss eine andere Unterhaltung im gleichen belegbaren Projekt identifizieren. Ein allgemeiner Chat ist kein Ersatzbeleg für Projektmitgliedschaft. Übergabe und Fortsetzung verbrauchen jeweils Budget.

Nur die eigene Studio-Seite darf die Automatik starten. Inhaltsmeldungen werden gegen Erweiterungs-ID, Tab, Dokument, Chatadresse und Ticket geprüft. Die Auswahl ist vor dem Sendeschritt erneut zu prüfen. Bewusste Pausen, manuelle Ausführung, fehlende Freigaben und unsichere Zustellbelege werden nicht durch Modellantworten aufgehoben.

## Grenzen

Die Umsetzung umgeht weder Login, CAPTCHA, Plattformlimits noch Freigabedialoge. Sie verwendet keine privaten ChatGPT-Endpunkte und keine übernommene Sitzung. Sichtbare Modell- und Thinking-Steuerungen sind Oberflächenbelege; sie belegen keine interne Ausführung des Dienstes. Semantische Ergebnisblöcke sind Meldungen des jeweiligen Chats und benötigen bei wichtigen Aufgaben eine unabhängige Prüfung.

Browseralarme ersetzen keinen dauerhaft laufenden Dienst: der Browser und Rechner müssen verfügbar sein. Der Service Worker kann beendet und später neu gestartet werden; Zustellbelege und Reservierungen werden dafür lokal gespeichert. Das Wiederaufnehmen nach einem echten Browserabbruch ist für dieses Paket noch nicht im installierten Browser nachgewiesen. [Service-Worker-Lebenszyklus](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle) · [Alarme](https://developer.chrome.com/docs/extensions/reference/api/alarms).

## Konto und native Arbeitsstände

Die Erweiterungsfreigabe des Nutzers und die technische Hostberechtigung klären nicht automatisch die Bedingungen des verwendeten ChatGPT-Kontos. Maßgeblich sind der konkrete Dienst, seine aktuellen Bedingungen und gegebenenfalls die Organisationsvorgaben. Offizielle Quellen: [EU-Nutzungsbedingungen](https://openai.com/policies/eu-terms-of-use/), [Services Agreement](https://openai.com/policies/services-agreement/).

Space ist optional. Ein vorhandener Link oder ein funktionierender Codex-Connector belegt nicht, dass der gebundene normale Projektchat die Seite lesen oder ändern kann. Benötigte native Rechte müssen im betreffenden Chat verfügbar sein. Das Studio selbst greift nicht direkt auf private Space-Schnittstellen zu. [Projects in ChatGPT](https://help.openai.com/en/articles/10169521-projects-in-chatgpt) · [Space in ChatGPT](https://help.openai.com/en/articles/20001549-getting-started-with-space-in-chatgpt).

Für Version 0.3.1 liegen in dieser Arbeitsumgebung keine frischen Nachweise eines installierten Chromium-Laufs, einer authentifizierten ChatGPT-/Space-Ausführung oder eines unbeaufsichtigten Dauerbetriebs vor. Historische Pilotprotokolle früherer Pakete ersetzen diese Nachweise nicht.
