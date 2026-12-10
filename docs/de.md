# ZTE-4G/5G-Router

Verfolge deinen **ZTE-4G/5G-Router** in Gladys Assistant: Stärke und Qualität des Mobilfunksignals,
Netzbetreiber und Netztyp, ob die mobilen Daten verbunden sind, den Datenverbrauch dieses Monats und
die ungelesenen SMS, mit Szenen bei empfangener SMS. Alles bleibt in deinem lokalen Netz: Die
Integration spricht über goform, die Schnittstelle seiner Webseiten, mit dem Router, ohne Cloud.

Ohne die Hardware entwickelt: Rückmeldungen willkommen, in
[den Issues des Projekts](https://github.com/guim31/gladys-zte-router/issues). Diese Integration ist
nicht mit ZTE verbunden.

## Überblick

- **Signal**: Signalbalken (0 bis 5), RSRP, RSRQ und SINR der 4G-Zelle, und der 5G-Zelle, wenn der
  Router in 5G verbunden ist.
- **Netz**: Netztyp (5G, 5G NSA, 4G+, 4G, 3G, 2G oder Kein Netz) und Netzbetreiber.
- **Mobile Daten**: ob die Datenverbindung steht, und der Datenverbrauch dieses Monats, wie ihn der
  Router zählt.
- **SMS**: die Zahl der ungelesenen SMS, und ein Szenenauslöser für jede empfangene SMS.
- **SMS-Versand, standardmäßig aus**: eine Szenenaktion, sobald du sie erlaubst.
- **Widget**: der Router auf einen Blick.

## Voraussetzungen

- Ein ZTE-Router oder MiFi, dessen Weboberfläche goform nutzt (`/goform/goform_get_cmd_process`),
  von Gladys im lokalen Netz erreichbar.
- Das Passwort seiner Weboberfläche (oft auf dem Aufkleber unter dem Router).
- Gladys Assistant 5.1 oder neuer.

### Unterstützte Modelle

Die 4G/5G-Router und MiFi von ZTE und von den Anbietern, die sie unter eigenem Namen verkaufen:
MC801A (HyperBox 5G), MC888, MC889, MF286, MF286R, MF289F (GigaCube, Gigabox), MF279, MF823, MF831,
MF920, MF971… Die drei Anmeldeverfahren dieser Firmwares werden unterstützt: SHA-256 mit einer
Einmal-Nonce (die meisten neueren Firmwares), einfaches SHA-256 und Base64 (die ältesten Seiten). Das
Verfahren wird vom Router gelesen, bevor das Passwort gesendet wird. Nicht unterstützt: die
ZXIC-Firmwares (`/reqproc/proc_get`), der ZTE G5 Ultra, Firmwares mit Benutzernamen und die
ZTE-Glasfaserboxen (GPON).

## Konfiguration

- **Adresse des Routers**: die lokale Adresse der Weboberfläche, zum Beispiel `192.168.0.1` (oder
  `192.168.32.1`, `192.168.8.1` je nach Anbieter). Füge bei Bedarf `:Port` hinzu, und beginne mit
  `https://`, wenn der Router nur über HTTPS antwortet (sein selbstsigniertes Zertifikat wird
  akzeptiert).
- **Passwort**: das Passwort der Weboberfläche.
- **Aktualisierungsintervall**: 15 Sekunden bis 5 Minuten (standardmäßig 30 Sekunden).
- **SMS-Versand erlauben**: standardmäßig aus. Eingeschaltet kann die Szenenaktion „SMS senden“
  Nachrichten von der SIM des Routers senden; dein Tarif kann sie berechnen.
- **Sprache der Namen**: die Sprache der Funktionsnamen und des Netztyps, festgelegt, wenn das Gerät
  zu Gladys hinzugefügt wird (standardmäßig Französisch).

Starte dann **Verbindung testen** und füge den Router im Tab **Entdecken** hinzu.

## Geräte

### Der Router

Ein Gerät pro Router, nach seinem Modell benannt (zum Beispiel „ZTE MC801A“). Eine Funktion erscheint,
sobald der Router ihren Wert mindestens einmal geliefert hat: Ein 4G-Router hat keine 5G-Funktionen.

| Funktion               | Typ                | Hinweise                                        |
| ---------------------- | ------------------ | ----------------------------------------------- |
| Signalbalken           | Signal, 0 bis 5    | wie vom Router angezeigt                        |
| 4G-RSRP (dBm)          | Signal, ganzzahlig | Empfangsleistung, -80 ist gut, -110 ist schwach |
| 4G-RSRQ (dB)           | Signal, ganzzahlig | Qualität, -10 ist gut, -15 ist schlecht         |
| 4G-SINR (dB)           | Signal, ganzzahlig | Signal zu Rauschen, 20 ist ausgezeichnet        |
| 5G-RSRP (dBm)          | Signal, ganzzahlig | die 5G-Zelle, nur in 5G                         |
| 5G-RSRQ (dB)           | Signal, ganzzahlig | die 5G-Zelle                                    |
| 5G-SINR (dB)           | Signal, ganzzahlig | die 5G-Zelle                                    |
| Netztyp                | Text               | 5G, 5G NSA, 4G+, 4G, 3G, 2G, Kein Netz          |
| Netzbetreiber          | Text               | das Netz, das der Router nutzt                  |
| Mobile Daten verbunden | binär, 1 verbunden | die Datenverbindung des Routers                 |
| Daten diesen Monat     | Größe, GB          | empfangen + gesendet, vom Router gezählt        |
| Ungelesene SMS         | Zähler             | noch nicht gelesene Nachrichten des Routers     |

Die Werte werden im gewählten Intervall gelesen, und nur die Änderungen gehen an Gladys. Gerundet wird
auf ganze Zahlen: Der Router selbst liefert die meisten dieser Werte ganzzahlig.

## Widgets

**ZTE-Router**: die Signalbalken, die Daten des Monats, die ungelesenen SMS, dann eine Statusliste mit
den mobilen Daten, Netz und Betreiber, RSRP und SINR. Jeder Block lässt sich in den Einstellungen des
Widgets ausblenden. Das Widget funktioniert schon, bevor das Gerät zu Gladys hinzugefügt ist.

## Szenenauslöser

- **SMS empfangen**: Der Router hat eine SMS empfangen. Variablen: Absender, Text, Datum. Lass den
  Absenderfilter leer für jede Nummer, oder gib ihn so ein, wie der Router ihn anzeigt (oft mit
  Ländervorwahl, `+49…`). Der Text der SMS wird nie in die Protokolle der Integration geschrieben. Alte
  Nachrichten, die vor dem Start der Integration da waren, lösen nichts aus.
- **Mobile Daten verloren**: Die Datenverbindung des Routers bricht ab. Variable: letzter Netztyp. Ein ausgeschalteter oder nicht erreichbarer Router löst nichts aus: Status der Integration und Gerät zeigen ihn als nicht erreichbar.
- **Mobile Daten wieder da**: Die Verbindung ist zurück. Variablen: Netztyp, Dauer des Ausfalls (Minuten).

Für eine Signalschwelle (RSRP unter -110 dBm zum Beispiel) nimm den üblichen Geräteauslöser von
Gladys auf der passenden Funktion: Er bietet schon Schwellen.

## Szenenaktionen

**SMS senden**: sendet eine SMS von der SIM des Routers an eine Telefonnummer (Ziffern, mit `+` und
Ländervorwahl), mit einer Nachricht von höchstens 335 Zeichen (in GSM-7-Bit gesendet, wenn alle Zeichen es erlauben, was weniger Teile kostet); Szenenvariablen sind in beiden möglich.
Braucht **SMS-Versand erlauben** in der Konfiguration, sonst schlägt die Aktion rot fehl. Ausgabe:
`status`, `sent`, wenn der Router den Versand bestätigt hat, `pending`, wenn er die Nachricht
angenommen, aber noch nicht bestätigt hat.

## Konfigurationsaktionen

**Verbindung testen**: meldet sich sofort am Router an (auch nach einem abgelehnten Passwort), liest
ihn und zeigt Modell, Firmware, Netz, Signal, mobile Daten, ungelesene SMS und ob der SMS-Versand
erlaubt ist.

## Szenenbeispiele

- Die SMS deiner Alarmanlage oder deines GSM-Toröffners auf Telegram erhalten: Auslöser **SMS
  empfangen** mit dem Absender der Alarmanlage, Aktion „Nachricht senden“ mit
  `{{triggerEvent.data.text}}`.
- Gewarnt werden, wenn die 4G-Verbindung abbricht: Auslöser **Mobile Daten verloren**, dann eine
  Benachrichtigung.
- Ein täglicher SMS-Bericht aus einem Haus ohne Internetbox: eine geplante Szene mit **SMS senden**.

## Netzwerknutzung

Alles bleibt lokal, zwischen Gladys und dem Router. Bei jeder Abfrage meldet sich die Integration an
(der Router liefert eine Einmal-Nonce), liest alle Werte in einer Anfrage, liest die Liste der letzten
20 SMS, wenn sich die Zahl der ungelesenen ändert, und alle 5 Minuten, und meldet sich wieder ab: Der Router erlaubt nur eine
Administratorsitzung, und die Abmeldung lässt die Weboberfläche nutzbar. Das sind fünf Anfragen pro
Abfrage. Nichts wird in den Router geschrieben, außer den SMS, die du sendest.

## Fehlerbehebung

- **Der Router antwortet unter dieser Adresse nicht**: Prüfe die Adresse, und ob Gladys den Router
  erreicht (der Router ist oft ein Gateway in einem anderen Subnetz als dein Hauptnetz).
- **Keine ZTE-goform-Weboberfläche unter dieser Adresse**: Ein anderes Gerät antwortet, oder eine
  Firmware, die die Integration noch nicht unterstützt (siehe Unterstützte Modelle).
- **Passwort vom Router abgelehnt**: Prüfe das Passwort; die Integration wartet dann eine Stunde bis
  zum nächsten Versuch (wenige Fehlschläge sperren die Anmeldung), oder versucht es sofort, wenn du die
  Konfiguration speicherst oder Verbindung testen startest.
- **Zu viele fehlgeschlagene Anmeldungen**: Der Router lehnt einige Minuten jede Anmeldung ab; die
  Integration wartet zehn Minuten.
- **Jemand ist an der Weboberfläche angemeldet**: Diese Router erlauben nur einen Administrator
  gleichzeitig. Das Lesen geht zwei Minuten nach deiner Abmeldung von der Weboberfläche weiter. Dieselbe Meldung erscheint, wenn der Router sagt, dass von der Adresse von Gladys schon eine Sitzung offen ist: Die Integration hält sich dann zurück, statt diese Sitzung zu beenden.
- Mehr Details mit `LOG_LEVEL=debug` in den Protokollen der Integration (nie das Passwort, die
  Nummern oder die Texte der SMS).

## Grenzen

- Ohne die Hardware entwickelt, nach den veröffentlichten goform-Antworten dieser Router und ihren
  Open-Source-Werkzeugen: Manche Firmwares benennen einen Wert vielleicht anders.
- Eine SMS, die vor der nächsten Abfrage der Integration in der Weboberfläche gelesen wird, löst nichts
  aus.
- Neuere Firmwares, die den Inhalt der SMS verschlüsseln, geben dem Auslöser einen leeren Text, und der SMS-Versand wird darauf abgelehnt.
- Die Daten des Monats sind der Zähler des Routers, zurückgesetzt an dem Tag, den er wählt.
- Die Integration markiert die SMS nicht als gelesen und löscht sie nicht.

## Rückmeldungen

Fragen, Modelle, die funktionieren oder nicht, fehlende Werte: Öffne ein Issue auf
[github.com/guim31/gladys-zte-router/issues](https://github.com/guim31/gladys-zte-router/issues).
Das Wissen über das Protokoll stammt aus den Open-Source-Projekten, die diese Router steuern
(python-zte-mc801a, ZTE-MC-Home-assistant, cpe-dash).
