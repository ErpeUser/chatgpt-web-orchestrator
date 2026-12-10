# ChatGPT Exporter 3.1.0 DE – Referenzquelle

- Unveränderte, vom Nutzer bereitgestellte Datei: `ChatGPT-Exporter-3.1.0-DE.txt`.
- Ursprünglicher Dateiname: `ChatGPT-Exporter-3.1.0-DE(1).txt`.
- SHA-256: `c3df2b5c09f7d931aead41bb672cda0daa548cd644fecab18069b40f9780a1d4`.
- Der Userscript-Kopf nennt pionxzh (deutsche Community-Fassung), Version 3.1.0 und MIT.
- Öffentliche Herkunftsreferenz: https://github.com/pionxzh/chatgpt-exporter
- Lizenzreferenz: https://github.com/pionxzh/chatgpt-exporter/blob/master/LICENSE

Das Repository dokumentiert in `docs/orchestrator/picker-provenance.md` bereits die Übernahme eines früheren lokalen Dateistands mit anderer SHA-256. Die neue Datei ist eine separate Referenz; keine unveränderte Laufzeitabhängigkeit. Prüfe bei jeder tatsächlichen Übernahme die Herkunft und Lizenz des betreffenden Bestandteils, einschließlich gebündelter Drittbibliotheken. Bewahre die erforderlichen Copyright- und Lizenztexte. Die Datei enthält auch interne Netzwerkzugriffe; diese werden nicht als neue Schnittstelle des Studio vorausgesetzt oder übernommen. Referenzdatei nicht ausführen und nicht in das Extension-Paket kopieren. Bevorzuge autorisierte native Bedienoberflächen und verfügbare Exporte. Temporärer Chat und Modellwahl: Abschnitt `Local extension: Chat defaults`. Exporte: `exportToMarkdown`, `exportAllToMarkdown`, `conversationToMarkdown`, `generateZip`.

Verifiziert am 10.12.2026 auf Commit `4c41bb5c9be946129a21e1885cb79fd5003109ee`: SHA-256 entspricht dem oben genannten Wert, 15.178 Zeilen; die explizite `packageEntries`-Liste in `scripts/package-orchestrator.mjs` enthält keine Referenzdatei. Native Chat-/Personalisierungsfunktionen bis Zeile 14364 sind gezielt für Task 6 geeignet; die Projekt-Exportlisten und private Export-Akquisition sind keine native Projektanlage oder freigegebene Datenquelle. Konkrete Entscheidungen und Versionsabgrenzung stehen in [source-audit.md](../../docs/orchestrator/source-audit.md).
