# Universal Visual Workflow Studio
## Verbindliche Projektvision, Funktionsanforderungen und Entwicklungsgrundsätze

**GitHub-Repository:** https://github.com/ErpeUser/chatgpt-web-orchestrator

Die nachfolgende Projektbeschreibung definiert den verbindlichen Soll-Zustand der Anwendung. Sie dient als zentrale Grundlage für sämtliche Code-Analysen, Architekturentscheidungen, Weiterentwicklungen, Refactorings, Designentscheidungen und Implementierungen.

Die Projektvision hat grundsätzlich Vorrang vor der bisherigen Implementierung.

## 1. Projektvision

Das Universal Visual Workflow Studio ist eine universelle Browser-Erweiterung für ChatGPT Web, die es Nutzern ermöglicht, individuelle Multi-Agenten-Systeme und automatisierte Workflows über eine moderne, intuitive und maximal flexible grafische Oberfläche zu erstellen, zu konfigurieren, auszuführen und zu überwachen.

Die Erweiterung ist selbst keine künstliche Intelligenz und kein eigenständiges Agentensystem. Sie stellt ausschließlich die technische Infrastruktur bereit, mit der Nutzer ihre eigenen Agentensysteme auf Grundlage vorhandener ChatGPT-Unterhaltungen realisieren können.

Sie verbindet, beobachtet und steuert ChatGPT-Unterhaltungen entsprechend der vom Nutzer definierten Konfiguration.

**Maximale funktionale Flexibilität bei minimaler technischer und visueller Komplexität.**

Die Erweiterung stellt die Infrastruktur bereit. Der Nutzer definiert die Struktur. ChatGPT übernimmt die eigentliche Arbeit.

## 2. Zielgruppe und Anwendungsbereich

Die Erweiterung richtet sich an sämtliche ChatGPT-Web-Nutzer, unabhängig von ihren technischen Vorkenntnissen.

Einsteiger sollen innerhalb kürzester Zeit beispielsweise zwei miteinander kommunizierende Chats konfigurieren können. Fortgeschrittene Nutzer sollen beliebig komplexe, verschachtelte und dynamische Multi-Agenten-Workflows realisieren können.

Die Erweiterung ist universell einsetzbar und nicht auf bestimmte Fachgebiete, Projekte, Arbeitsmethoden oder Agentenrollen beschränkt.

Einfache und komplexe Anwendungsfälle sollen auf denselben technischen und grafischen Grundmechanismen basieren.

## 3. Grundlegende Systemarchitektur

Die Erweiterung beschränkt sich auf die technische Orchestrierung vorhandener ChatGPT-Web-Funktionalitäten.

Sie übernimmt insbesondere:

- Verwaltung und Überwachung von Chats.
- Erstellung und Zuordnung neuer Chats und Projekte.
- Ausführung und Überwachung konfigurierter Workflows.
- Weiterleitung von Nachrichten und Arbeitsergebnissen.
- Auswertung definierter Ausführungsbedingungen.
- Modell- und Thinking-Auswahl.
- Konfigurierbare Behandlung von Zustimmungsanfragen.
- Einfache technische Wiederherstellungsmaßnahmen.
- Verwaltung technischer Zustände und Einstellungen.

Sämtliche fachliche Intelligenz verbleibt bei ChatGPT. Die Erweiterung entwickelt keine eigene Strategie, trifft keine fachlichen Entscheidungen und generiert keine eigenständigen fachlichen Prompts.

Es werden keine eigene KI, kein externer KI-Dienst, keine API-basierte Modellausführung, kein eigener Backend-Server und keine separate Agentenplattform benötigt.

Alle sequenziellen, parallelen, hybriden und sonstigen Workflow-Strukturen sollen auf einer gemeinsamen, möglichst schlanken Workflow-Engine basieren.

Sämtliche Interaktionen mit ChatGPT Web sollen über einen konsolidierten ChatGPT-Adapter erfolgen. Änderungen an der ChatGPT-Weboberfläche sollen dadurch möglichst zentral berücksichtigt werden können.

Mehrere konkurrierende Implementierungen derselben Funktion sind zu vermeiden.

## 4. Grafisches Workflow-System

Das Herzstück der Erweiterung ist ein frei konfigurierbarer grafischer Workflow-Editor auf Basis eines flexiblen Graphen-Systems.

Nutzer können Chats, Gruppen, Untergruppen und Verbindungen visuell erstellen, bearbeiten, verschieben und miteinander kombinieren.

Das System soll mit möglichst wenigen universellen, flexibel kombinierbaren Bausteinen auskommen, anstatt zahlreiche spezialisierte Knotentypen und Sondermechanismen zu implementieren.

Unterstützt werden insbesondere:

- Einzelne Chats.
- Sequenzielle Ausführung.
- Parallele Ausführung.
- Hybride Ausführung.
- Verschachtelte Gruppen und Untergruppen.
- Individuelle Abhängigkeiten.
- Bedingte Verzweigungen.
- Zusammenführung mehrerer Ausführungspfade.
- Wiederholungen und Schleifen.
- Ereignisgesteuerte Ausführung.
- Individuelle Start- und Abschlussbedingungen.
- Zeitgesteuerte Ausführung und Verzögerungen.

Jede dieser Strukturen soll mit anderen Strukturen frei kombinierbar sein.

Eine Gruppe kann beispielsweise intern parallel arbeiten, auf das Ergebnis einer anderen Gruppe warten und anschließend eine sequenziell arbeitende Gruppe aktivieren. Ebenso können einzelne Chats oder vollständige Gruppen in beliebige Wiederholungsstrukturen eingebunden werden.

Die grafische Anordnung soll manuell und durch eine automatische Layout-Funktion erfolgen können. Änderungen sollen über Undo und Redo rückgängig gemacht beziehungsweise wiederhergestellt werden können.

Die Erweiterung schreibt keine bestimmte Arbeitsweise vor. Supervisoren, Reviewer, Worker, Prompt-Generatoren oder andere Agentenrollen entstehen ausschließlich durch die Konfiguration des Nutzers und die Aufgabenstellungen innerhalb der jeweiligen Chats.

## 5. Chat- und Projektverwaltung

Bestehende ChatGPT-Unterhaltungen können einem oder mehreren Workflow-Bereichen zugeordnet werden. Alternativ kann die Erweiterung neue Unterhaltungen erstellen und diese bei Bedarf einem vorhandenen oder neu erstellten ChatGPT-Projekt zuordnen.

Der Nutzer soll insbesondere wählen können zwischen:

- Verwendung eines bestehenden Chats.
- Erstellung eines neuen regulären Chats.
- Erstellung eines neuen Projektchats.
- Erstellung eines temporären Chats, soweit nativ verfügbar.

Ein logisch definierter Agent soll nicht dauerhaft an eine bestimmte Chat-Unterhaltung gebunden sein müssen. Die tatsächliche Unterhaltung kann bei Bedarf ausgetauscht werden, während ihre Funktion innerhalb des Workflows erhalten bleibt.

Ein Chat kann mehrfach innerhalb eines Workflows verwendet werden, sofern seine Nachrichten kontrolliert und ohne widersprüchliche gleichzeitige Ausführung verarbeitet werden.

Die konkrete technische Verwaltung von Browser-Tabs und Chat-Unterhaltungen soll möglichst einfach, ressourcenschonend und zuverlässig umgesetzt werden.

## 6. Prompt- und Informationsübertragung

Prompts werden entweder vom Nutzer definiert oder durch andere ChatGPT-Unterhaltungen generiert. Einfache Nachrichten und Antwortweitergaben funktionieren ohne vorgeschriebenes strukturiertes Agentenprotokoll. Technische Antwortformate werden nur verwendet, wenn die konfigurierte Logik sie benötigt.

Der Nutzer entscheidet, welche Informationen zwischen Chats übertragen werden.

Als grundlegende Übertragungsoptionen dienen:

- Fest definierter Prompt.
- Letzte Antwort eines anderen Chats.
- Gesamter verfügbarer Chatverlauf.
- Zuletzt ausgegebene, technisch übertragbare Datei.

Prompts können wiederholt, dynamisch erzeugt oder mit den vorgesehenen Informationsquellen verbunden werden.

Einfache Variablen und Platzhalter sollen die Verwendung dynamischer Inhalte ermöglichen, beispielsweise die automatische Einbindung der letzten Antwort eines anderen Chats.

Ein Chat kann dadurch auch ausschließlich die Aufgabe erhalten, Prompts für andere Chats zu generieren.

Unnötig komplexe Textfilter, individuelle Textextraktionssysteme und zusätzliche Verarbeitungsebenen sollen vermieden werden.

Die Erweiterung verarbeitet die ausgewählten Informationen technisch, ohne deren fachliche Bedeutung selbst interpretieren zu müssen.

## 7. Ausführungslogik

Die Ausführung eines Workflows richtet sich ausschließlich nach seiner Konfiguration.

Ein Chat kann beispielsweise aktiviert werden, nachdem:

- Ein anderer Chat seine Antwort abgeschlossen hat.
- Eine individuell definierte Zeit nach einer Antwort vergangen ist.
- Eine Gruppe ihre Arbeit beendet hat.
- Ein bestimmter Befehl oder ein vereinbartes Ergebnis ausgegeben wurde.
- Mehrere definierte Voraussetzungen erfüllt wurden.
- Eine bestimmte Uhrzeit oder ein wiederkehrendes Zeitintervall erreicht wurde.
- Der Nutzer die Ausführung manuell gestartet hat.

Zeitverzögerungen sollen individuell für Chats, Gruppen und deren Auslöser konfigurierbar sein. Bestehende Chats können auch ausschließlich beobachtet oder als Informationsquelle verwendet werden, ohne zuvor eine automatische Nachricht zu senden; der Nutzer bestimmt, ob eine bereits vorhandene oder die nächste abgeschlossene Antwort verwendet wird.

Workflows können einmalig, mehrfach, bis zum Erreichen einer bestimmten Bedingung oder bewusst ohne vorab definierte Anzahl an Durchläufen ausgeführt werden.

Auch die Entscheidung über die Fortsetzung oder Beendigung eines Workflows kann einem beliebigen Chat übertragen werden. Die Erweiterung wertet dessen vereinbartes Ergebnis technisch aus und setzt die konfigurierte Ausführungslogik entsprechend fort.

Beispielsweise kann ein Chat nach jedem Durchlauf entscheiden, ob ein weiterer Durchlauf erforderlich ist.

Mehrere Workflows sollen unabhängig voneinander erstellt, verwaltet und gleichzeitig ausgeführt werden können.

Optional konfigurierbare Parallelitätsgrenzen sollen es ermöglichen, die Anzahl gleichzeitig arbeitender Chats zu beschränken.

Der Nutzer behält jederzeit die Möglichkeit, einzelne Chats, Gruppen, Workflows oder sämtliche automatisierten Aktivitäten zu pausieren oder zu beenden.

Ein globaler Notstopp soll unmittelbar alle weiteren automatisierten Aktionen unterbinden. Bereits an ChatGPT übermittelte Aktionen können dadurch nicht rückwirkend ungeschehen gemacht werden.

Zeitplanung und Dauerbetrieb setzen voraus, dass die erforderliche Browserumgebung verfügbar ist.

## 8. Modell-, Thinking- und Chat-Einstellungen

Für Chats, Gruppen und Workflows sollen die verfügbaren nativen ChatGPT-Modelle und Thinking-Einstellungen individuell konfigurierbar sein.

Die Erweiterung übernimmt bei Bedarf die automatische Auswahl der entsprechenden Einstellungen innerhalb der ChatGPT-Weboberfläche.

Zusätzlich soll konfigurierbar sein, ob neu erstellte Unterhaltungen reguläre oder temporäre Chats sein sollen und welche weiteren nativen Chat-Einstellungen verwendet werden, beispielsweise die Personalisierung temporärer Chats, sofern diese Auswahl nativ verfügbar ist.

Dabei sind vorhandene Implementierungen zur Modell-, Thinking- und temporären Chat-Auswahl bevorzugt wiederzuverwenden.

Insbesondere der bereitgestellte ChatGPT Exporter 3.1.0 DE enthält dafür relevante Implementierungen.

Die Erweiterung nutzt ausschließlich tatsächlich verfügbare und für den jeweiligen Nutzer zugängliche Optionen. Einstellungen sollen vor der automatisierten Verwendung überprüft werden.

## 9. Hierarchisches Einstellungssystem

Einstellungen sollen nach einem einfachen Vererbungsprinzip organisiert werden:

1. Globale Einstellungen.
2. Workflow-Einstellungen.
3. Gruppen- und Untergruppeneinstellungen.
4. Individuelle Chat-Einstellungen.
5. Individuelle Arbeitsschritte, soweit sinnvoll.

Spezifischere Einstellungen überschreiben übergeordnete Standardeinstellungen innerhalb der zulässigen Berechtigungen.

Dieses Prinzip soll möglichst einheitlich für Automatisierung, Modellwahl, Thinking, Chat-Typ, Zustimmungsbehandlung, Zeitverzögerungen, technische Wiederherstellung und weitere geeignete Einstellungen gelten.

Dadurch lassen sich umfangreiche Workflows mit wenigen Einstellungen konfigurieren, ohne auf individuelle Anpassungsmöglichkeiten verzichten zu müssen.

Nicht jede Einstellung muss mehrfach separat implementiert werden. Stattdessen ist ein gemeinsames, möglichst einfaches Vererbungsmodell anzustreben.

## 10. Zustimmungsanfragen

Die Behandlung von Zustimmungsanfragen soll flexibel konfigurierbar sein.

Der Nutzer kann zwischen manueller Behandlung, automatischer Zustimmung oder Ablehnung innerhalb ausdrücklich erteilter Berechtigungen und einer Entscheidungsweiterleitung an einen anderen Chat wählen.

Ein anderer Chat kann somit beispielsweise ausschließlich die Aufgabe erhalten, zulässige Zustimmungsanfragen zu bewerten und eine Entscheidung zurückzugeben.

Hierfür werden die für die Entscheidung notwendigen, zugänglichen Informationen übermittelt. Auf Wunsch können nativ sichtbare Thinking-Zusammenfassungen einbezogen werden; verborgene Denkprozesse werden nicht vorausgesetzt. Automatische Zustimmung oder Ablehnung gilt für alle im gewählten Umfang zulässigen Anfragen, ohne zusätzliche eigene Freigabestufen.

Die Erweiterung soll keine zusätzlichen fachlichen Entscheidungsregeln oder unnötigen eigenen Freigabestufen vorschreiben.

Verbindliche persönliche Freigaben, Sicherheitsmechanismen, Zugriffsrechte und Plattformbeschränkungen dürfen jedoch nicht umgangen werden.

## 11. Technische Überwachung und Wiederherstellung

Die Erweiterung soll den technischen Zustand der zugeordneten Chats beobachten und einfache, deterministisch umsetzbare Wiederherstellungsmaßnahmen ermöglichen.

Dazu gehören insbesondere:

- Erkennung laufender und abgeschlossener Antworten.
- Erkennung wartender oder blockierter Chats.
- Erkennung offensichtlicher technischer Fehler.
- Erneutes Laden einer fehlerhaften Webseite.
- Wiederaufnahme unterbrochener Abläufe.
- Erstellung eines Ersatzchats bei Bedarf.
- Wiederherstellung der vorgesehenen Chat-Einstellungen.
- Wiederherstellung des technischen Workflow-Zustands nach einem Browser- oder Computerneustart.

Bei eindeutig wiederherstellbaren Zuständen soll ein zuvor laufender Workflow entsprechend der Nutzerkonfiguration automatisch fortgesetzt werden können.

Unklare Zustände sollen nachvollziehbar angezeigt werden. Manuelle Eingaben und bereits erfolgte Nachrichtenübermittlungen sind angemessen zu berücksichtigen, ohne dafür unnötig komplexe Sonderarchitekturen aufzubauen.

Es soll kein eigenständig intelligentes oder übermäßig komplexes Fehlerbehebungssystem entwickelt werden.

Fachliche Fehlerbehebung, strategische Anpassungen und Qualitätskontrolle bleiben Aufgaben der jeweils konfigurierten ChatGPT-Unterhaltungen.

## 12. Automatische Kontextübergabe

Wenn eine Unterhaltung ihre nutzbare Kapazität erreicht oder aus technischen Gründen nicht sinnvoll fortgesetzt werden kann, soll die Erweiterung einen neuen Chat erstellen können.

Dabei soll der verfügbare bisherige Gesprächskontext automatisch übertragen werden.

Besonders relevant sind der aktuelle Arbeitsstand, die letzten Nachrichten, bisherige Entscheidungen, verfügbare Arbeitsreferenzen und noch offene Aufgaben.

Ein sinnvoller, anpassbarer Übergabeprompt soll den neuen Chat anweisen, die übergebenen Informationen vollständig einzulesen und die bisherige Arbeit möglichst nahtlos fortzusetzen.

Projektzugehörigkeit, Workflow-Position und individuelle Einstellungen sollen nach Möglichkeit erhalten bleiben.

Für diese Funktion ist insbesondere der vorhandene ChatGPT Exporter 3.1.0 DE als Referenz zu untersuchen.

Der Exportvorgang kann Zeit benötigen. Die Erweiterung soll deshalb den tatsächlichen Abschluss des Exports abwarten, anstatt allein anhand einer festen Zeitverzögerung von einem erfolgreichen Export auszugehen.

Falls der vollständige exportierte Chatverlauf zu umfangreich für eine direkte Kontextübergabe ist, kann ein separater Chat zur Zusammenfassung verwendet werden.

Dieser soll den verfügbaren bisherigen Kontext aufbereiten und insbesondere den aktuellen Arbeitsstand sowie die letzten relevanten Nachrichten erhalten. Die fachliche Zusammenfassung erfolgt durch ChatGPT und nicht durch die Erweiterung.

Für solche Hilfsaufgaben sollen wahlweise reguläre oder temporäre Chats verwendet werden können.

Der Nutzer soll nach Möglichkeit konfigurieren können, ob ein Hilfschat nach Erfüllung seiner Aufgabe geöffnet bleibt, geschlossen oder weiterverwendet wird.

Temporäre Chats sollen auch unabhängig von der Kontextübergabe als regulär konfigurierbare Workflow-Bausteine verwendbar sein. Dabei sind ihre tatsächlichen nativen Einschränkungen hinsichtlich Verfügbarkeit und Wiederaufnahme zu berücksichtigen.

Bessere oder einfachere Lösungen als der vorhandene Exporter dürfen bevorzugt werden.

## 13. Speicherung und Datenhaltung

Die Erweiterung verfolgt einen konsequent datensparsamen Ansatz.

Lokal gespeichert werden lediglich die für ihre Funktion notwendigen Daten, insbesondere:

- Einstellungen.
- Workflow-Konfigurationen.
- Grafische Strukturen.
- Chat-Zuordnungen und Referenzen.
- Definierte Prompts.
- Technische Ausführungszustände.
- Ein minimales technisches Ereignisprotokoll.

Das Ereignisprotokoll soll nachvollziehbar machen, wann ein Chat aktiviert wurde, warum ein Workflow wartet oder weshalb ein technischer Fehler aufgetreten ist.

Gesprächsinhalte, fachliche Arbeitsergebnisse, Dokumentationen und andere Arbeitsartefakte verbleiben grundsätzlich in ChatGPT beziehungsweise in den vom Nutzer verwendeten nativen Arbeitsumgebungen wie ChatGPT Space.

Für Informations- und Kontextübergaben dürfen notwendige Inhalte vorübergehend verarbeitet werden.

Eine redundante dauerhafte Speicherung vollständiger Chatverläufe, Arbeitsergebnisse oder unnötiger technischer Daten ist nicht vorgesehen.

Die Erweiterung soll kein zusätzliches Wissensmanagementsystem oder eine eigene fachliche Datenbank entwickeln.

## 14. Wiederverwendbarkeit und offene Struktur

Vollständige Workflows sowie einzelne Gruppen, Untergruppen und Teilstrukturen sollen gespeichert, dupliziert, exportiert, importiert und wiederverwendet werden können.

Workflow-Konfigurationen sollen in einem einfachen, strukturierten und maschinenlesbaren Format vorliegen.

Die grafische Darstellung und die textbasierte Konfiguration sollen möglichst auf demselben gemeinsamen Datenmodell basieren.

Dadurch soll grundsätzlich auch ChatGPT in der Lage sein, gültige Workflow-Konfigurationen zu erstellen oder Änderungen daran vorzuschlagen.

Eine durch ChatGPT erstellte Konfiguration soll über denselben Import-, Validierungs- und Ausführungsmechanismus verarbeitet werden können wie eine manuell erstellte Konfiguration.

Die Architektur soll zukünftige externe Anbindungen, beispielsweise über MCP, ermöglichen, ohne dafür bereits eine zusätzliche komplexe Infrastruktur implementieren zu müssen.

Es ist nicht erforderlich, eine eigenständige Chatbot-Steuerungsschnittstelle oder einen eigenen MCP-Server zu entwickeln, solange die grundlegende Struktur eine solche spätere Anbindung sinnvoll ermöglicht.

## 15. Änderungen, Prüfung und Testausführung

Laufende Workflows sollen nach Möglichkeit angepasst werden können.

Chats und Gruppen sollen hinzugefügt, entfernt, ausgetauscht oder neu verbunden werden können.

Falls eine Änderung eine laufende Ausführung beeinträchtigt, genügt eine einfache kontrollierte Pause mit anschließender Fortsetzung.

Auch manuelles Eingreifen in eine automatisierte ChatGPT-Unterhaltung soll grundsätzlich möglich sein. Anschließend soll der Workflow kontrolliert weitergeführt werden können.

Vor der Ausführung sollen tatsächliche Konfigurationsfehler, widersprüchliche Einstellungen, ungültige Verbindungen und nicht verfügbare, ausdrücklich ausgewählte bestehende Chats erkannt werden.

Ein noch nicht erstellter Chat ist hingegen kein Fehler, wenn die Konfiguration ausdrücklich dessen automatische Erstellung vorsieht.

Die Prüfung soll zwischen echten Fehlern und vorgesehenen, noch auszuführenden Aktionen unterscheiden.

Zusätzlich soll der Nutzer flexibel auswählen können, welchen Umfang er testweise oder regulär ausführen möchte:

- Einen vollständigen Workflow.
- Eine einzelne Gruppe oder Untergruppe.
- Einen einzelnen Chat beziehungsweise Arbeitsschritt.
- Mehrere ausgewählte Schritte oder Teilstrukturen.
- Einen bestimmten Abschnitt des Workflows.

Hierfür soll möglichst dieselbe Ausführungslogik wie für vollständige Workflows verwendet werden. Eine separate, komplexe Test-Engine ist nicht erforderlich.

Testausführungen, die tatsächlich Nachrichten an ChatGPT senden oder andere Aktionen auslösen, sollen entsprechend erkennbar sein.

Eine unnötig komplexe dynamische Ausführungsarchitektur ist für diese Anforderungen nicht erforderlich.

## 16. Benutzeroberfläche und Design

Die Benutzeroberfläche folgt dem Prinzip:

**Einfach beginnen, beliebig erweitern.**

Sie soll modern, hochwertig, intuitiv und visuell konsistent gestaltet sein, inspiriert von Google Material Design und fortschrittlichen grafischen Workflow-Anwendungen.

Der Workflow-Editor und das Live-Control-Center bilden eine gemeinsame Oberfläche.

Der Nutzer soll unmittelbar erkennen können, welche Chats arbeiten, denken, warten, pausieren, blockiert oder fertig sind, soweit diese Zustände technisch zuverlässig beobachtbar sind.

Die grafische Arbeitsfläche steht im Mittelpunkt der Anwendung. Chats, Gruppen und Verbindungen sollen möglichst intuitiv über direkte Interaktionen und Drag-and-drop bearbeitet werden können.

Komplexere Einstellungen erscheinen kontextbezogen und erst bei Bedarf.

Ein heller und dunkler Darstellungsmodus sollen unterstützt werden. Der Nutzer soll zwischen automatischer Anpassung an die Systemeinstellungen und einer manuellen Auswahl wechseln können.

Unnötige Texte, redundante Bedienelemente, überflüssige Unterseiten und visuelle Ablenkungen sind konsequent zu vermeiden.

Die Benutzeroberfläche soll durch ihre Gestaltung und Struktur weitgehend selbsterklärend sein.

Eine einfache, vollständig veränderbare Workflow-Vorlage soll den Einstieg erleichtern. Weitere Vorlagen können Nutzer eigenständig erstellen, importieren und exportieren.

Auch für die grafische Umsetzung sind etablierte Komponenten, Designsysteme und fortschrittliche Open-Source-Projekte zu untersuchen und bevorzugt wiederzuverwenden, sofern sie eine geeignete Grundlage darstellen.

## 17. Verbindliche Entwicklungsphilosophie

Die Entwicklung erfolgt nach dem Grundsatz:

**Bestehendes analysieren, Bewährtes wiederverwenden, Redundanzen konsolidieren und nur tatsächlich Fehlendes selbst entwickeln.**

Vor jeder größeren Eigenentwicklung sind vorhandene Implementierungen, geeignete Open-Source-Projekte, Bibliotheken, Erweiterungen und etablierte Designlösungen gezielt zu recherchieren, zu untersuchen und miteinander zu vergleichen.

Dabei soll nicht nur oberflächlich nach ähnlichen Projekten gesucht werden. Vielmehr sind die tatsächlich relevanten Implementierungen, ihre Architektur, Qualität, Fehlerbehandlung und Wiederverwendbarkeit zu analysieren.

Geeignete Komponenten sollen unter Berücksichtigung ihrer Qualität, Lizenzierung, Sicherheit und Kompatibilität wiederverwendet, angepasst und sinnvoll miteinander verbunden werden.

Besonders zu berücksichtigen sind:

- Die bestehende Codebase des ChatGPT Web Orchestrators.
- YOLO for ChatGPT als vorhandene technische Grundlage.
- Der bereitgestellte ChatGPT Exporter 3.1.0 DE.
- Vorhandene Modell-, Thinking-, Export- und Chat-Verwaltungsmechanismen.
- Etablierte grafische Workflow-Editoren und Designsysteme.
- Weitere geeignete Open-Source-Implementierungen.

Der vollständige bereitgestellte ChatGPT Exporter soll als nachvollziehbare Referenzquelle einschließlich seiner Herkunft und Lizenz im Repository abgelegt werden, sofern er dort nicht bereits vorhanden ist.

Insbesondere seine Implementierungen zur Modellauswahl, Thinking-Auswahl, temporären Chat-Verwaltung, Projektauswahl und zum Export verfügbarer Chat-Inhalte sind auf ihre tatsächliche Eignung zu untersuchen; eine native Projektzuordnung ist separat anhand der verfügbaren Oberfläche zu prüfen.

Referenzcode darf nicht ungeprüft übernommen werden. Nicht unterstützte Schnittstellen, unnötige Berechtigungen und ungeeignete Implementierungsdetails sind zu vermeiden.

Jede zusätzliche Codezeile, Abhängigkeit, Einstellung und UI-Komponente muss einen konkreten Nutzen erfüllen.

Parallele Implementierungen identischer Funktionen sollen zusammengeführt werden. Unnötige Abstraktionen, Spezialfälle, redundante Module und übermäßig komplexe Architekturen sind zu vermeiden.

Wiederverwendung bedeutet nicht, vollständige fremde Projekte unkritisch miteinander zu verbinden. Ziel ist eine konsolidierte Gesamtlösung, die geeignete Bestandteile vorhandener Projekte sinnvoll integriert.

Die technische Umsetzung soll stets auf die einfachste vollständige Lösung ausgerichtet sein.

## 18. Vorrang der Projektvision und Altcode-Bereinigung

Die bestehende Implementierung stellt eine Ausgangsbasis dar, aber keine unveränderliche Architekturvorgabe.

Die Projektvision hat jederzeit Vorrang vor dem aktuellen Codebestand.

Bestehende Komponenten dürfen grundlegend refaktoriert, konsolidiert, ersetzt oder entfernt werden, wenn dadurch eine einfachere, zuverlässigere, modernere und besser geeignete Gesamtlösung entsteht.

Nicht mehr benötigter Altcode soll vollständig aus der aktiven Codebase entfernt werden.

Überholte Implementierungen, ungenutzte Dateien, redundante Funktionen, nicht mehr erforderliche Kompatibilitätsschichten, überflüssige Abhängigkeiten und obsolete Konfigurationen sollen nicht allein aus historischen Gründen beibehalten werden.

Die Git-Historie dient der Nachvollziehbarkeit früherer Implementierungen. Lizenz- und Herkunftsnachweise sowie tatsächlich benötigte Referenzquellen bleiben erhalten.

Die Entwicklung soll nicht ausschließlich aus dem fortlaufenden Hinzufügen neuer Funktionen bestehen. Bestehende Strukturen sind regelmäßig auf Vereinfachungs-, Konsolidierungs- und Verbesserungspotenziale zu untersuchen.

## 19. Qualitätssicherung

Die Implementierung soll durch geeignete, reproduzierbare automatisierte Code-, Funktions- und Integrationstests abgesichert werden.

Bestandene geeignete Code-Tests sind als Entwicklungsnachweis grundsätzlich ausreichend.

Reale Browsertests können ergänzend erfolgen, sind jedoch keine zwingende Voraussetzung für jede einzelne Entwicklungsaufgabe.

Nicht durchgeführte Prüfungen dürfen nicht als bestanden dargestellt werden. Code-Tests allein belegen keine tatsächlich geprüfte Live-Kompatibilität mit ChatGPT Web.

Tests sollen insbesondere die gemeinsamen technischen Mechanismen, Workflow-Ausführung, Einstellungshierarchien, Informationsübertragung, technische Zustandsverwaltung und relevante Fehlerfälle absichern.

Die Qualitätssicherung soll zielgerichtet und angemessen bleiben. Unnötig komplexe Prüfarchitekturen und redundante Tests sind zu vermeiden.

Qualität entsteht insbesondere durch klare Architektur, Wiederverwendung bewährter Lösungen, geringe Komplexität und nachvollziehbare technische Funktionalität.

## 20. Dokumentation und Handbuch

Das Projekt soll über ein vollständiges, verständliches und praxisorientiertes Handbuch verfügen.

Dieses soll insbesondere Installation, Einstieg, Bedienung, Workflow-Erstellung, grafische Bausteine, Einstellungen, Informationsübertragung, Modellwahl, temporäre Chats, Automatisierung, Zeitplanung, Teil- und Testausführung, Import und Export, Wiederherstellung sowie technische Grenzen nachvollziehbar erklären.

Einfache Beispiele sollen den Einstieg ermöglichen, ohne eine bestimmte fachliche Arbeitsweise vorzugeben.

Die Entwicklerdokumentation soll zusätzlich die Architektur, verwendete Komponenten, Herkunft wiederverwendeter Implementierungen und wesentliche Entwicklungsentscheidungen dokumentieren.

Die Dokumentation soll dem tatsächlichen Implementierungsstand entsprechen und bei Änderungen entsprechend aktualisiert werden.

## Zusammenfassung und übergeordnete Entscheidungsregel

Das Universal Visual Workflow Studio soll keine eigene Intelligenz entwickeln, sondern die vorhandene Intelligenz von ChatGPT Web auf möglichst flexible, einfache und leistungsfähige Weise miteinander verbinden.

Die Erweiterung stellt die technische Infrastruktur bereit. Der Nutzer definiert die Struktur. ChatGPT übernimmt die eigentliche Arbeit.

Bei jeder Architektur-, Design- und Implementierungsentscheidung ist zu prüfen:

1. Unterstützt die Lösung die eigentliche Projektvision?
2. Existiert bereits eine geeignete, bewährte Implementierung?
3. Kann die Funktion durch vorhandene gemeinsame Mechanismen realisiert werden?
4. Kann bestehender Code konsolidiert, vereinfacht oder entfernt werden?
5. Bleibt die Anwendung für Einsteiger verständlich und für fortgeschrittene Nutzer flexibel?
6. Ist die Lösung technisch nachvollziehbar und ausreichend überprüfbar?
7. Gibt es eine einfachere Lösung mit demselben funktionalen Ergebnis?

Das angestrebte Ergebnis ist eine möglichst schlanke, moderne, hochwertige und universell einsetzbare Browser-Erweiterung, mit der sowohl einfache Chat-Automatisierungen als auch komplexe individuelle Multi-Agenten-Systeme realisiert werden können.

**Maximale Flexibilität. Minimale Komplexität. Konsequente Wiederverwendung. Eine konsolidierte Gesamtlösung.**
