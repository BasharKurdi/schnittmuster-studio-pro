# Dokumentation der linken Werkzeugleiste (`لوحة الباترون 2D`)

Diese Dokumentation beschreibt alle **24 Knöpfe** (21 Zeichen-Werkzeuge in 4 Gruppen plus 3 Steuerungs-Knöpfe unten) in der linken CAD-Werkzeugleiste des Haupt-Studios (`لوحة الباترون 2D`). Alle Angaben basieren direkt auf dem echten Quellcode ([`src/App.tsx`](../src/App.tsx), [`src/studioEngine.ts`](../src/studioEngine.ts), [`src/studio/renderers.ts`](../src/studio/renderers.ts) und [`src/studio/i18n.ts`](../src/studio/i18n.ts)).

---

## 1. Kurze Übersicht

- **Position im Studio:** Schwebende 2-spaltige Werkzeugleiste links unten in der Ansicht `لوحة الباترون 2D` (auf kleinen Bildschirmen als waagerechte Leiste am unteren Rand).
- **Anzahl der Knöpfe:** **24 Knöpfe** insgesamt:
  - **21 Zeichen- und Bearbeitungswerkzeuge** (unterteilt in 4 Gruppen durch Trennlinien)
  - **3 Steuerungs-Knöpfe** am unteren Ende: **Rückgängig** (`↶`), **Vorwärts** (`↷`) und **Einstellungen / Zahnrad** (`⚙`)
- **Echter Funktionsstatus:**
  - **19 der 21 Werkzeuge** funktionieren vollständig.
  - **2 Werkzeuge** (`pleat` / Falte und `join` / Zusammenfügen) funktionieren **teilweise** (mathematisch vereinfacht, siehe Hinweise unten).
  - **0 Werkzeuge** sind komplett ohne Funktion.
  - Alle **3 unteren Steuerungs-Knöpfe** funktionieren vollständig.
- **Übernahme in Exporte:** Alle Änderungen mit den Werkzeugen (außer dem reinen Messwerkzeug `ruler`) werden in `state.cad.overrides` bzw. `state.cad.customPieces` gespeichert und automatisch in **PDF A4, PDF A0, Beamer-PDF, SVG 1:1, DXF** sowie in **`مخطط القص`** übernommen.

---

## 2. Gesamt-Tabelle aller 24 Knöpfe

*(Reihenfolge exakt von oben nach unten, zeilenweise links → rechts wie im 2-Spalten-Raster auf Desktop)*

| # | Gruppe | Symbol / Aussehen | Exakter Name (Arabisch) | Interne ID (`data-tool` / `id`) | Kurze Erklärung | Echter Status |
|---|---|---|---|---|---|---|
| 1 | Gruppe 1 | Hand | `تحديد وتحريك اللوحة` | `data-tool="pan"` | Arbeitsfläche verschieben & Schnittteile auswählen | **Funktioniert** |
| 2 | Gruppe 1 | 4-Wege-Pfeil | `تحريك القطع` | `data-tool="move"` | Einzelne Schnittteile frei auf dem Bogen verschieben | **Funktioniert** |
| 3 | Gruppe 1 | Linie mit 3 Quadraten | `تعديل النقاط والمنحنيات` | `data-tool="node"` | Einzelne Eck-/Kurvenpunkte einer Kontur ziehen | **Funktioniert** |
| 4 | Gruppe 1 | Kreis mit Plus (`+`) | `إضافة / حذف نقطة` | `data-tool="addnode"` | Punkt auf Kante einfügen; mit `Shift`+Klick löschen | **Funktioniert** |
| 5 | Gruppe 1 | Bogen mit 3 Punkten | `تشكيل منحنى سلس` | `data-tool="curve"` | Gerade Kante per Ziehen weich zu einer Kurve biegen | **Funktioniert** |
| 6 | Gruppe 1 | Schere | `قص وتقسيم القطعة` | `data-tool="split"` | Schnittteil entlang einer 2-Punkt-Linie in 2 Teile trennen | **Funktioniert** |
| 7 | Gruppe 2 | Stift / Feder | `رسم قطعة جديدة يدوياً` | `data-tool="poly"` | Freies Schnittteil Punkt für Punkt von Grund auf zeichnen | **Funktioniert** |
| 8 | Gruppe 2 | Rechteck | `رسم مستطيل / شريط` | `data-tool="rect"` | Rechteck/Streifen (z. B. Bund, Blende) nach cm-Maß setzen | **Funktioniert** |
| 9 | Gruppe 2 | Kreis mit Innenkreis | `رسم دائرة / تنورة كلوش` | `data-tool="circle"` | Kreis- oder Tellerrock/Volant nach Radius & Winkel setzen | **Funktioniert** |
| 10 | Gruppe 2 | Senkrechte Linie + Pfeil | `تعيين خط طية القماش` | `data-tool="fold"` | Kante als Stoffbruch (0 cm Nahtzugabe) setzen/aufheben | **Funktioniert** |
| 11 | Gruppe 3 | Kleines Dreieck auf Linie | `إضافة علامة مطابقة (Knips)` | `data-tool="notch"` | Passzeichen (Knips) auf eine Nähkante setzen | **Funktioniert** |
| 12 | Gruppe 3 | V-Form (Abnäher) | `رسم بنسة يدوية` | `data-tool="dart"` | Manuellen Abnäher über 3 Klicks im Teil einzeichnen | **Funktioniert** |
| 13 | Gruppe 3 | Senkrechter Doppelpfeil | `رسم اتجاه النسيج` | `data-tool="grain"` | Fadenlauf-Pfeil über 2 Klicks neu festlegen | **Funktioniert** |
| 14 | Gruppe 3 | 3 waagerechte Striche | `عراوي وأزرار متساوية` | `data-tool="buttons"` | Gleichmäßige Knopfloch-Reihe zwischen 2 Punkten setzen | **Funktioniert** |
| 15 | Gruppe 3 | Großes `T` | `ملاحظة نصية على الباترون` | `data-tool="note"` | Eigenen Text auf ein Schnittteil schreiben (`Shift` löscht) | **Funktioniert** |
| 16 | Gruppe 3 | Lineal | `مسطرة القياس` | `data-tool="ruler"` (`#btnRulerTool`) | Abstand zwischen 2 Punkten in cm messen | **Funktioniert** |
| 17 | Gruppe 4 | Gespreiztes Dreieck | `توسيع وتفريغ (فان / Slash & Spread)` | `data-tool="spread"` | Schnittteil an einer Linie aufdrehen/erweitern (+ cm) | **Funktioniert** |
| 18 | Gruppe 4 | Linie + gestrichelte Linie + Pfeil | `توسيع / تضييق حافة (Offset)` | `data-tool="offset"` | Einzelne Kante parallel nach außen (+) oder innen (−) schieben | **Funktioniert** |
| 19 | Gruppe 4 | Zickzack-Falte | `إضافة كسرة (Pleat)` | `data-tool="pleat"` | Gelegte Falte (inkl. Breite & Knipse) in ein Teil einfügen | **Teilweise** |
| 20 | Gruppe 4 | Zwei Rechtecke verbunden | `دمج قطعتين (Join)` | `data-tool="join"` | Zwei Schnittteile zu einem zusammenfügen (konvexe Hülle) | **Teilweise** |
| 21 | Gruppe 4 | Glatte Kurve mit Punkt | `تنعيم المنحنى (Smooth)` | `data-tool="smooth"` | Stumpfe Ecken eines Schnittteils automatisch abrunden | **Funktioniert** |
| 22 | Gruppe 5 | Pfeil nach links (`↶`) | `تراجع (Ctrl+Z)` | `id="btnUndo"` | Letzte CAD-Änderung rückgängig machen (bis 40 Schritte) | **Funktioniert** |
| 23 | Gruppe 5 | Pfeil nach rechts (`↷`) | `Redo (Ctrl+Y)` *(engl. Tooltip)* | `id="btnRedo"` | Rückgängig gemachte CAD-Änderung wiederherstellen | **Funktioniert** |
| 24 | Gruppe 5 | Zahnrad (`⚙`) | `خيارات اللوحة والشبكة` | `cadOptsPopover` | Öffnet Menü für 1-cm-Raster, Einrasten, Leere Fläche & Reset | **Funktioniert** |

---

## 3. Detaillierte Erklärung aller 21 Werkzeuge (Gruppe 1 bis Gruppe 4)

### Gruppe 1: Auswählen, Verschieben, Formen & Schneiden

#### 1. Hand — Auswählen & Verschieben (`تحديد وتحريك اللوحة`)
- **Was es macht:** Standard-Werkzeug zum Navigieren auf der Zeichenfläche. Du kannst den gesamten Bogen verschieben oder ein einzelnes Schnittteil anklicken, um das Eigenschaften-Fenster (`pieceInspector`) und die Schnell-Leiste (+5 %, −5 %, 90° drehen, spiegeln) zu öffnen.
- **So benutzt man es:** Auf freien Hintergrund klicken und ziehen verschiebt die Ansicht. Klick auf ein Schnittteil markiert es. Mausrad zoomt rein/raus (auf Touchscreens: 2-Finger-Pinch).
- **Beispiel beim Nähen:** Überblick über alle Teile behalten, ein bestimmtes Teil auswählen und umbenennen oder spiegeln.
- **Auswirkung auf Daten / Export:** Reine Navigation/Auswahl; verändert keine Exportdaten.
- **Grenzen / Hinweise:** Mit der mittleren Maustaste lässt sich die Fläche auch in anderen Werkzeugen verschieben.
- **Fundstelle im Code:** `src/App.tsx:1038`, `src/studioEngine.ts:2285-2288`, `2432-2436`.

#### 2. 4-Wege-Pfeil — Teil verschieben (`تحريك القطع`)
- **Was es macht:** Verschiebt ein einzelnes Schnittteil frei an eine andere Position auf dem Bogen, z. B. um Teile platzsparend oder übersichtlicher anzuordnen.
- **So benutzt man es:** Werkzeug wählen, ein Schnittteil anklicken, Maustaste gedrückt halten und ziehen. Beim Loslassen bleibt das Teil an der neuen Position (mit aktivem Raster in 0,5-cm-Schritten).
- **Beispiel beim Nähen:** Vorderteil und Rückenteil nebeneinanderlegen, um Seitennaht-Längen optisch zu vergleichen.
- **Auswirkung auf Daten / Export:** Speichert neue `x`/`y`-Koordinaten in `state.cad.overrides`; Position wird in PDF/SVG/DXF übernommen.
- **Grenzen / Hinweise:** Die minimale Position ist fest auf `x >= 1 cm`, `y >= 13 cm` begrenzt (damit das Kontrollquadrat oben frei bleibt).
- **Fundstelle im Code:** `src/App.tsx:1046`, `src/studioEngine.ts:2272-2284`, `2437-2444`.

#### 3. Linie mit 3 Quadraten — Punkte bearbeiten (`تعديل النقاط والمنحنيات`)
- **Was es macht:** Zeigt alle Eck- und Kurvenpunkte (blaue Griffpunkte) der Schnittteile an und lässt dich jeden einzelnen Punkt frei ziehen, um Konturen exakt umzuformen.
- **So benutzt man es:** Werkzeug aktivieren, einen blauen Punkt auf der Nählinie anklicken und ziehen. Die Nahtzugabe wird sofort live neu berechnet.
- **Beispiel beim Nähen:** Halsausschnitt etwas tiefer ziehen, Schulternaht steiler stellen oder Armloch enger formen.
- **Auswirkung auf Daten / Export:** Aktualisiert `ov.sewPts` direkt; alle Exporte und der Zuschnittplan übernehmen die neue Form.
- **Grenzen / Hinweise:** Auf leere Fläche klicken und ziehen verschiebt in diesem Modus weiterhin die Ansicht.
- **Fundstelle im Code:** `src/App.tsx:1056`, `src/studioEngine.ts:2243-2252`, `2445-2452`.

#### 4. Kreis mit Plus — Punkt hinzufügen / löschen (`إضافة / حذف نقطة`)
- **Was es macht:** Fügt einen neuen Bearbeitungspunkt auf einer bestehenden Kante ein oder löscht einen überflüssigen Punkt.
- **So benutzt man es:** Auf eine Nähkante klicken (innerhalb von 3,5 cm Abstand) fügt dort einen neuen Punkt ein. `Shift` + Klick auf einen vorhandenen blauen Punkt löscht ihn (solange mehr als 3 Punkte übrig bleiben).
- **Beispiel beim Nähen:** Einen zusätzlichen Punkt in der Mitte der Seitennaht setzen, um dort eine Taillierung einzuziehen.
- **Auswirkung auf Daten / Export:** Ändert `ov.sewPts`; voll exportierbar.
- **Grenzen / Hinweise:** Das Löschen mit `Shift`+Klick funktioniert nur per Tastatur (auf dem Handy ohne Tastatur nicht direkt erreichbar).
- **Fundstelle im Code:** `src/App.tsx:1064`, `src/studioEngine.ts:2795-2816`.

#### 5. Bogen mit 3 Punkten — Kante biegen (`تشكيل منحنى سلس`)
- **Was es macht:** Verwandelt eine gerade Kante zwischen zwei Punkten per Ziehen in eine weiche quadratische Bézier-Kurve (aufgeteilt in 6 saubere Kurvensegmente).
- **So benutzt man es:** Werkzeug wählen, nahe einer Kante (< 4 cm) klicken, Maustaste gedrückt halten und in die gewünschte Kurvenrichtung ziehen. Beim Loslassen wird die Kurve fest übernommen (`Esc` bricht ab).
- **Beispiel beim Nähen:** Geraden Saum leicht abrunden (Hemdsaum) oder Hüftkurve weicher gestalten.
- **Auswirkung auf Daten / Export:** Ersetzt das gerade Segment in `ov.sewPts` durch die berechneten Kurvenpunkte; voll in allen Exporten.
- **Grenzen / Hinweise:** Funktioniert sowohl per Maus als auch per Touch.
- **Fundstelle im Code:** `src/App.tsx:1071`, `src/studioEngine.ts:2253-2271`, `2453-2462`, `2466`.

#### 6. Schere — Teil zerschneiden (`قص وتقسيم القطعة`)
- **Was es macht:** Schneidet ein Schnittteil entlang einer geraden Linie sauber in zwei eigenständige Schnittteile (inkl. neuer Nahtzugabe an beiden Schnittkanten).
- **So benutzt man es:** Punkt 1 auf einer Seite des Teils anklicken, dann Punkt 2 auf der gegenüberliegenden Seite anklicken. `Esc` bricht nach dem ersten Punkt ab.
- **Beispiel beim Nähen:** Wiener Naht / Prinzessnaht anlegen, Passe (Sattel) am Rückenteil abtrennen oder Colorblocking-Teilung erstellen.
- **Auswirkung auf Daten / Export:** Erzeugt zwei vollwertige Schnittteile in `overrides`/`customPieces`; beide werden normal exportiert und im Zuschnittplan berücksichtigt.
- **Grenzen / Hinweise:** Die Linie muss das Teil wirklich von außen nach außen durchschneiden, sonst erscheint der Hinweis `cadSplitMiss`.
- **Fundstelle im Code:** `src/App.tsx:1079`, `src/studioEngine.ts:2498-2509`.

---

### Gruppe 2: Neue Grundformen & Stoffbruch

#### 7. Stift / Feder — Freies Schnittteil zeichnen (`رسم قطعة جديدة يدوياً`)
- **Was es macht:** Zeichnet ein komplett neues, freies Schnittteil (Polygon) Punkt für Punkt auf die Arbeitsfläche.
- **So benutzt man es:** Nacheinander Punkte anklicken. Zum Abschließen entweder wieder auf den ersten Punkt klicken, Doppelklick machen, `Enter` drücken oder oben in der Aktionsleiste auf „إنهاء“ klicken. `Esc` bricht ab.
- **Beispiel beim Nähen:** Eigene aufgesetzte Tasche, speziellen Kragen oder Beleg frei konstruieren.
- **Auswirkung auf Daten / Export:** Legt ein neues Teil in `state.cad.customPieces` an; erscheint in allen Exporten und in `مخطط القص`.
- **Grenzen / Hinweise:** Mindestens 3 Punkte erforderlich.
- **Fundstelle im Code:** `src/App.tsx:1092`, `src/studioEngine.ts:2490-2495`, `2863`, `2876`.

#### 8. Rechteck — Rechteck / Streifen (`رسم مستطيل / شريط`)
- **Was es macht:** Erzeugt ein maßgenaues Rechteck anhand der oben in der Aktionsleiste (`cadRectControls`) eingestellten Breite und Höhe in cm.
- **So benutzt man es:** Oben Breite × Höhe (cm) eingeben und entweder auf den Button „إضافة مستطيل“ klicken oder direkt an die gewünschte Stelle auf der Zeichenfläche klicken.
- **Beispiel beim Nähen:** Taillenbund, Knopfleiste, Bindegürtel, Manschette oder Schrägband-Streifen.
- **Auswirkung auf Daten / Export:** Neues vollwertiges Teil in `state.cad.customPieces`; komplett exportierbar.
- **Grenzen / Hinweise:** Keine.
- **Fundstelle im Code:** `src/App.tsx:1099`, `src/studioEngine.ts:2496`.

#### 9. Kreis mit Innenkreis — Kreis / Tellerrock (`رسم دائرة / تنورة كلوش`)
- **Was es macht:** Erzeugt einen Kreis, Halbkreis, Viertelkreis oder Ring (Tellerrock / Volant) nach Radius, Innenöffnung und Winkel in `cadCircleControls`.
- **So benutzt man es:** Oben Werte einstellen und auf die Zeichenfläche klicken (oder Button in der Aktionsleiste nutzen).
- **Beispiel beim Nähen:** Tellerrock, Glockenärmel-Volant oder Rüsche.
- **Auswirkung auf Daten / Export:** Neues Teil in `state.cad.customPieces`; komplett exportierbar.
- **Grenzen / Hinweise:** Keine.
- **Fundstelle im Code:** `src/App.tsx:1104`, `src/studioEngine.ts:2497`.

#### 10. Senkrechte Linie + Pfeil — Stoffbruch setzen (`تعيين خط طية القماش`)
- **Was es macht:** Markiert eine Kante eines Schnittteils als Stoffbruch (`1x im Bruch`) und setzt die Nahtzugabe an genau dieser Kante auf `0 cm`. Ein erneuter Klick auf dieselbe Kante hebt den Stoffbruch wieder auf (`2x zuschneiden`).
- **So benutzt man es:** Werkzeug wählen und direkt auf die gewünschte Kante (innerhalb von 4,5 cm) klicken.
- **Beispiel beim Nähen:** Vordere oder hintere Mitte als Stoffbruch festlegen.
- **Auswirkung auf Daten / Export:** Setzt `ov.onFold`, `ov.foldEdge` und `ov.cutLabel`; wird korrekt in PDF/SVG/DXF und `مخطط القص` berücksichtigt.
- **Grenzen / Hinweise:** Funktioniert nur auf einer Kante pro Teil gleichzeitig.
- **Fundstelle im Code:** `src/App.tsx:1110`, `src/studioEngine.ts:2510-2542`.

---

### Gruppe 3: Schnitt-Markierungen & Messen

#### 11. Kleines Dreieck — Knips / Passzeichen (`إضافة علامة مطابقة (Knips)`)
- **Was es macht:** Setzt ein kleines Passzeichen (Knips) senkrecht auf die angeklickte Nähkante.
- **So benutzt man es:** Werkzeug wählen und auf eine Nähkante (< 4,5 cm Abstand) klicken.
- **Beispiel beim Nähen:** Taillenhöhe an Seitennaht markieren oder Ärmeleinsatzpunkt am Armloch kennzeichnen.
- **Auswirkung auf Daten / Export:** Speichert den Knips in `ov.notches`; wird in PDF/SVG/DXF mitgedruckt.
- **Grenzen / Hinweise:** Einzelne manuelle Knipse lassen sich aktuell nur über „Rückgängig“ wieder entfernen (kein einzelnes Lösch-Werkzeug).
- **Fundstelle im Code:** `src/App.tsx:1121`, `src/studioEngine.ts:2817-2828`.

#### 12. V-Form — Abnäher zeichnen (`رسم بنسة يدوية`)
- **Was es macht:** Zeichnet eine sichtbare Abnäher-Markierung (V-Form) als Hilfslinie auf ein Schnittteil.
- **So benutzt man es:** 3 Punkte nacheinander im Schnittteil anklicken: 1. linker Schenkel (Basis), 2. Abnäherspitze, 3. rechter Schenkel (Basis). `Esc` bricht ab.
- **Beispiel beim Nähen:** Brust- oder Taillenabnäher manuell einzeichnen.
- **Auswirkung auf Daten / Export:** Speichert die 3 Punkte in `ov.darts`; wird in PDF/SVG/DXF als Innenlinie mitgedruckt.
- **Grenzen / Hinweise:** Zeichnet die Abnäher-Linie nur ein, verbreitert aber nicht automatisch die Außenkontur des Teils.
- **Fundstelle im Code:** `src/App.tsx:1127`, `src/studioEngine.ts:2829-2843`.

#### 13. Senkrechter Doppelpfeil — Fadenlauf (`رسم اتجاه النسيج`)
- **Was es macht:** Legt Richtung und Position des Fadenlauf-Pfeils auf einem Schnittteil neu fest.
- **So benutzt man es:** Startpunkt und Endpunkt innerhalb eines Schnittteils anklicken. `Esc` bricht ab.
- **Beispiel beim Nähen:** Fadenlauf auf 45° (Schrägfadenlauf) für einen fließenden Rock oder Besatz drehen.
- **Auswirkung auf Daten / Export:** Überschreibt `ov.grainline`; wird in PDF/SVG/DXF mitgedruckt.
- **Grenzen / Hinweise:** Ersetzt den bisherigen Fadenlauf des Teils.
- **Fundstelle im Code:** `src/App.tsx:1133`, `src/studioEngine.ts:2844-2858`.

#### 14. 3 waagerechte Striche — Knopflöcher (`عراوي وأزرار متساوية`)
- **Was es macht:** Verteilt eine wählbare Anzahl (1 bis 20) gleichmäßiger Knopfloch-Markierungen entlang einer Linie zwischen zwei Punkten.
- **So benutzt man es:** Oben in `cadButtonControls` die Anzahl eingeben (Standard: 5), dann Startpunkt und Endpunkt auf dem Schnittteil anklicken. `Esc` bricht ab.
- **Beispiel beim Nähen:** Knopfleiste an Hemd, Bluse, Mantel oder Kleid exakt einteilen.
- **Auswirkung auf Daten / Export:** Speichert alle Positionen in `ov.buttons`; wird in PDF/SVG/DXF mitgedruckt.
- **Grenzen / Hinweise:** Knopflöcher stehen immer im 90°-Winkel zur gezogenen Linie.
- **Fundstelle im Code:** `src/App.tsx:1140`, `src/studioEngine.ts:2543-2570`.

#### 15. Großes `T` — Text-Notiz (`ملاحظة نصية على الباترون`)
- **Was es macht:** Schreibt eine eigene Beschriftung oder Näh-Notiz direkt auf ein Schnittteil.
- **So benutzt man es:** Oben in `cadNoteControls` den Text eingeben und auf die gewünschte Stelle im Schnittteil klicken. `Shift` + Klick nahe einer Notiz (< 5 cm) löscht sie wieder.
- **Beispiel beim Nähen:** Hinweise wie „Einlage aufbügeln“, „Hier einreihen“ oder Kundenname direkt aufs Teil schreiben.
- **Auswirkung auf Daten / Export:** Speichert in `ov.annotations`; wird in PDF/SVG/DXF mitgedruckt.
- **Grenzen / Hinweise:** Ohne Eingabetext wird automatisch `علامة خياطة` (bzw. `Markierung`) eingesetzt.
- **Fundstelle im Code:** `src/App.tsx:1153`, `src/studioEngine.ts:2571-2602`.

#### 16. Lineal — Messwerkzeug (`مسطرة القياس`)
- **Was es macht:** Misst den genauen geraden Abstand in Zentimetern zwischen zwei beliebigen Punkten auf der Zeichenfläche.
- **So benutzt man es:** Punkt 1 anklicken, dann Punkt 2 anklicken. Der Abstand erscheint oben im Feld `rulerReadout` (z. B. `مسطرة القياس: 14.5 cm`). Ein dritter Klick startet eine neue Messung.
- **Beispiel beim Nähen:** Schulterbreite, Rocklänge oder Ausschnitt-Tiefe schnell nachmessen.
- **Auswirkung auf Daten / Export:** Reine Anzeige; wird **nicht** mitgedruckt oder gespeichert.
- **Grenzen / Hinweise:** Misst nur Luftlinie (keine gebogene Kurvenlänge).
- **Fundstelle im Code:** `src/App.tsx:1160`, `src/studioEngine.ts:2479-2489`.

---

### Gruppe 4: Profi-Schneiderwerkzeuge

#### 17. Gespreiztes Dreieck — Aufdrehen / Erweitern (`توسيع وتفريغ (فان / Slash & Spread)`)
- **Was es macht:** Dreht eine Seite eines Schnittteils um einen Drehpunkt auf, um mehr Weite (z. B. am Saum oder Ärmel) zu erzeugen.
- **So benutzt man es:** Oben in `cadSpreadControls` die gewünschte Erweiterung in cm einstellen (1 bis 40 cm, Standard 8 cm). Dann 1. Drehpunkt (z. B. Taille/Schulter) anklicken und 2. den aufzuspreizenden Rand (z. B. Saum) anklicken.
- **Beispiel beim Nähen:** Geraden Rock zu einer A-Linie aufdrehen oder Puffärmel aufweiten.
- **Auswirkung auf Daten / Export:** Rotiert die betroffenen Punkte in `ov.sewPts`; voll in allen Exporten.
- **Grenzen / Hinweise:** Es werden alle Punkte auf einer Seite der gedachten Linie gedreht; bei Kanten mit sehr wenigen Punkten kann die Verbindungslinie leicht gestreckt wirken.
- **Fundstelle im Code:** `src/App.tsx:1173`, `src/studioEngine.ts:2603-2638`.

#### 18. Linie + Pfeil — Kante parallel versetzen (`توسيع / تضييق حافة (Offset)`)
- **Was es macht:** Verschiebt eine angeklickte Kante parallel nach außen (positiver Wert, z. B. `+2 cm`) oder nach innen (negativer Wert, z. B. `-2 cm`).
- **So benutzt man es:** Oben in `cadOffsetControls` den Wert in cm eingeben (−20 bis +20 cm, Standard `2`) und dann auf die gewünschte Kante klicken.
- **Beispiel beim Nähen:** Rock um 5 cm verlängern, Seitennaht um 1,5 cm weiter machen oder Halsausschnitt erweitern.
- **Auswirkung auf Daten / Export:** Verschiebt die beiden Endpunkte der Kante in `ov.sewPts`; voll in allen Exporten.
- **Grenzen / Hinweise:** Verschiebt immer nur das eine angeklickte Kanten-Segment (bei stark unterteilten Kurven also nur das lokale Teilstück).
- **Fundstelle im Code:** `src/App.tsx:1179`, `src/studioEngine.ts:2639-2676`.

#### 19. Zickzack-Falte — Falte einfügen (`إضافة كسرة (Pleat)`) — *Status: Teilweise*
- **Was es macht:** Fügt an der angeklickten X-Position eine gelegte Falte ein, verbreitert das Teil rechts davon um `2 × Faltentiefe` und setzt oben 3 Knipse sowie eine Text-Notiz (`كسرة X سم`).
- **So benutzt man es:** Oben in `cadPleatControls` die Faltentiefe in cm einstellen (1 bis 15 cm, Standard `4`) und innen auf die gewünschte Position im Schnittteil klicken.
- **Beispiel beim Nähen:** Kellerfalte oder gelegte Rockfalte in ein gerades Rockteil einbauen.
- **Auswirkung auf Daten / Export:** Aktualisiert `ov.sewPts`, `ov.notches` und `ov.annotations`; wird exportiert.
- **Grenzen / Hinweise:** **Teilweise:** Alle Punkte rechts der Klick-Position (`pt[0] > lx`) werden simpel waagerecht verschoben und die Knipse immer auf `minY` gesetzt. Bei stark geschwungenen oder schrägen Teilen kann die Kontur dadurch unsauber werden.
- **Fundstelle im Code:** `src/App.tsx:1186`, `src/studioEngine.ts:2677-2702`.

#### 20. Zwei verbundene Rechtecke — Teile zusammenfügen (`دمج قطعتين (Join)`) — *Status: Teilweise*
- **Was es macht:** Fügt zwei Schnittteile zu einem einzigen Teil zusammen und entfernt/versteckt das zweite Teil.
- **So benutzt man es:** Erstes Schnittteil anklicken, dann zweites Schnittteil anklicken.
- **Beispiel beim Nähen:** Zwei einfache rechteckige Teile (z. B. Bund + Verlängerung) wieder zu einem Stück verbinden.
- **Auswirkung auf Daten / Export:** Überschreibt Teil 1 in `overrides` und löscht/versteckt Teil 2; wird exportiert.
- **Grenzen / Hinweise:** **Teilweise:** Der Code berechnet eine **konvexe Hülle** (Convex Hull) um alle Punkte beider Teile (`src/studioEngine.ts:2725-2740`). Nach innen gewölbte Kurven (z. B. Armloch oder Halsausschnitt) werden dadurch mit einer geraden Linie überbrückt und gehen verloren.
- **Fundstelle im Code:** `src/App.tsx:1191`, `src/studioEngine.ts:2703-2760`.

#### 21. Glatte Kurve — Kontur glätten (`تنعيم المنحنى (Smooth)`)
- **Was es macht:** Rundet alle stumpfen Ecken (`>= 115°`) eines Schnittteils automatisch ab (Chaikin-Verfahren), während echte scharfe Ecken (`< 115°`, z. B. 90°-Saumecken) spitz bleiben.
- **So benutzt man es:** Werkzeug wählen und einfach einmal auf das gewünschte Schnittteil klicken.
- **Beispiel beim Nähen:** Handgezeichnete oder nach dem Aufdrehen leicht eckige Armloch-/Hüftkurven sauber abrunden.
- **Auswirkung auf Daten / Export:** Verfeinert `ov.sewPts`; voll in allen Exporten.
- **Grenzen / Hinweise:** Funktioniert nur, solange das Teil zwischen 4 und 96 Punkte hat. Hat ein Teil bereits mehr als 96 Punkte, passiert beim Klick still nichts (ohne Meldung).
- **Fundstelle im Code:** `src/App.tsx:1198`, `src/studioEngine.ts:2761-2794`.

---

## 4. Die untersten 3 Knöpfe (Gruppe 5)

### 22. Rückgängig (`↶`, `id="btnUndo"`) & 23. Vorwärts (`↷`, `id="btnRedo"`)
- **Speichertiefe:** Bis zu **40 Schritte** (`state.cad.undoStack`, ältester Schritt wird ab 41 entfernt).
- **Welche Aktionen werden erfasst:** Jede Änderung an `state.cad.overrides` (Verschieben, Punkte ziehen/einfügen/löschen, Kurve biegen, Teilen, Stoffbruch, Knips, Abnäher, Fadenlauf, Knopflöcher, Notizen, Spread, Offset, Pleat, Join, Smooth), neue/gelöschte `customPieces` sowie das Umschalten von `blankMode`.
- **Nicht erfasst:** Zoomen, Ansicht verschieben (`pan`), Messen (`ruler`) und Änderungen an den Körpermaßen in der rechten Seitenleiste.
- **Tastenkürzel:** `Ctrl+Z` (bzw. `Cmd+Z`) für Rückgängig; `Ctrl+Y` oder `Ctrl+Shift+Z` für Vorwärts.
- **Hinweis:** `btnRedo` hat im Code (`src/App.tsx:1221`) aktuell noch den englischen Tooltip `Redo (Ctrl+Y)` ohne `aria-label`.
- **Fundstelle im Code:** `src/App.tsx:1208-1224`, `src/studioEngine.ts:159-203`, `2150-2151`, `2870-2875`.

### 24. Zahnrad — Einstellungen (`⚙`, `cadOptsPopover`)
Ein Klick auf das Zahnrad öffnet das schwebende Menü **`خيارات اللوحة والشبكة`** (`#cadOptsPopover`) mit genau **4 Optionen**:
1. **`شبكة 1 سم` (`#optDraftGrid`):** Schaltet das feine 1-cm-Hintergrundraster auf der Zeichenfläche ein/aus (Standard: an).
2. **`التقاط للشبكة` (`#optSnapGrid`):** Schaltet das Einrasten beim Zeichnen/Verschieben ein/aus (an = 0,5-cm-Schritte, aus = 0,1-cm-Schritte; Standard: an).
3. **`لوحة فارغة (رسم حر)` / `إظهار الباترون الجاهز` (`#btnBlankCanvas`):** Blendet das automatisch erzeugte Schnittmuster aus, um komplett frei von Null zu zeichnen (wechselt dabei automatisch auf das Stift-Werkzeug `poly`).
4. **`إلغاء التعديلات اليدوية` (`#btnResetManual`):** Erscheint nur, wenn manuelle CAD-Änderungen vorhanden sind; setzt alle manuellen Änderungen zurück auf das ursprüngliche Schnittmuster.
- **Fundstelle im Code:** `src/App.tsx:1227-1288`, `src/studioEngine.ts:2139-2159`.

---

## 5. Kurzes Praxis-Fazit

### Die 6 wichtigsten Werkzeuge für den Alltag
1. **Auswählen (`pan`)** — Überblick, Zoomen, Teil markieren.
2. **Teil verschieben (`move`)** — Teile sauber nebeneinanderlegen.
3. **Punkte bearbeiten (`node`)** & **Kante biegen (`curve`)** — Ausschnitt, Armloch und Kurven fein anpassen.
4. **Kante versetzen (`offset`)** — Schnell verlängern, verkürzen oder weiter machen.
5. **Messen (`ruler`)** — Kurz Abstände kontrollieren.
6. **Rückgängig (`↶`)** — Sicher ausprobieren ohne Angst vor Fehlern.

### Konkrete Verbesserungsvorschläge aus dem Code-Check
1. **`join` (`دمج قطعتين`):** Konvexe Hülle durch echte Kanten-Vereinigung ersetzen, damit Armlöcher und Ausschnitte beim Zusammenfügen nicht gerade abgeschnitten werden.
2. **`pleat` (`إضافة كسرة`):** Sauberes Einfügen neuer Eckpunkte an der Falten-Linie, damit auch geschwungene Ober-/Unterkanten sauber bleiben.
3. **`btnRedo` & `smooth`:** Bei `btnRedo` den englischen Tooltip auf Arabisch (`إعادة (Ctrl+Y)`) angleichen und bei `smooth` eine kurze Meldung anzeigen, wenn ein Teil bereits > 96 Punkte hat.

### Alle Tastenkürzel im Code (`src/studioEngine.ts:2866-2890`)
| Taste | Funktion |
|---|---|
| `Ctrl+Z` / `Cmd+Z` | Letzten CAD-Schritt rückgängig machen (`undoCad`) |
| `Ctrl+Y` / `Ctrl+Shift+Z` | Schritt wiederherstellen (`redoCad`) |
| `Enter` | Laufendes Freihand-Polygon (`poly`, ab 3 Punkten) abschließen |
| `Esc` | Laufendes Zeichnen (`poly`, `dart`, `grain`, `split`, `buttons`, `curve`) oder offene Export-Fenster abbrechen |
| `Shift` + Klick | Bei `addnode`: Punkt löschen · Bei `note`: nächste Text-Notiz löschen |
| Doppelklick | Laufendes Freihand-Polygon (`poly`, ab 3 Punkten) abschließen |
| Mittlere Maustaste | Arbeitsfläche in jedem Werkzeug verschieben |
