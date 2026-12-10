# Gepinnte YOLO-Basis unter Windows

Stand 08.12.2026. Node.js `24.21.0`, npm `12.1.0`, Git `2.56.0.windows.1`. Originalautor-Commit `d018c6a9402685bf9bb90bd508988267c5895be8` aus `https://github.com/iamppl-blip/chatgpt-yolo.git`. Details in [source-audit.md](source-audit.md).

| Prüfung | Beobachtung |
|---|---|
| Original `check`, `verify:extension`, `package` | Exit 0. Verify prüft 38 Dateieinträge. Paket in `dist/yolo`. |
| Original `npm test` und `validate:core` | Im normalen Windows-Checkout 266 von 269. Eine Assertion erwartet LF, Git für Windows hat CRLF ausgecheckt. Zwei Tests erzeugen ein POSIX-Shellskript als `ffprobe`; Windows ruft das echte Programm für synthetische MP4-Dateien auf. Im reinen LF-Checkout 267 von 269. |
| Eingrenzung | `node --test tests/portability-integration.test.js tests/validate-asset-manifest.test.js` reproduzierte drei Fehler. Teständerung `5f152dc` normalisiert Zeilenenden in der Assertion und setzt den `ffprobe`-Stub testlokal an `execFileSync`. Derselbe Lauf danach 22 von 22, gesamte YOLO-Node-Suite 269 von 269. |
| Paketgleichheit | Die SHA-256-Werte aller 38 verpackten Dateien vor und nach der Testkorrektur stimmten überein. Originalruntime unverändert. |
| Weitere Prüfskripte | Der vorhandene direkte Windows-Einstieg zweier Wartungsskripte vergleicht `import.meta.url` mit einer rohen Windows-Pfadzeichenfolge. Ein Exit 0 allein ist hierfür kein Nachweis. Die Installations-Policy wurde separat über URL-Anpassung aufgerufen. Der Marketing-Asset-Validator prüfte alle 12 Assets mit LF-Quellstand und normalisierten Pfaden. |
| Chromium 158, Browserprofil `cgpt-yolo-baseline` | Unverändertes entpacktes Paket wurde im isolierten Profil als aktiv angezeigt. `options.html` war erreichbar, mit Queue, Approvals, Recovery, Safety und Vorlagen. Die Automationsschalter waren ohne Zielchat inaktiv. Die sichtbare Option zum Entwurfsschutz ist verpflichtend. Keine echte Chatseite im Baseline-Profil geöffnet. |

## Schnittstellen und Lücken

- `background.js` serialisiert Änderungen an der lokalen `queue.js` und bindet Schreiboperationen an den sendenden Tab und die dauerhafte Gesprächs-ID. `coordinator.js` schützt konkurrierende Aktionen und `lifecycle.js` schützt unter anderem den Composer-Entwurf. `command-runtime.js` benutzt die Seitensignale für die automatische Ausführung, inklusive Modellmarkern im laufenden Chat. Die Node-Suite enthält Regressionen für Stopp, unklare Zustellung, Hard-Caps und Relaunch.
- `config.js` kennt bereits Chat-URLs und Limits. `shared.js` kapselt Chrome-Speicheroperationen. Beide sind ohne Hostzugriff verwendbar. `commands.js` `/handoff` erzeugt eine Textanweisung und erstellt keinen neuen projektgebundenen Chat.
- Eine Aufgaben-ID mit Generation/Revision, R07-Nachweisidentität, Space-Rollenbindung und die bestätigte Wiederaufnahme im selben Projekt fehlen in der Basis. Für diese Lücken wird der bestätigte Hauptpfad separat gepackt. Das vollständige YOLO-Paket ist ausschließlich Referenz für die isolierte Prüfung.
