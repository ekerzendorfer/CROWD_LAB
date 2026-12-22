# 📡 CROWD-LAB (`v1.0`)

**Verteilte Live-Experimente für Hörsaal & Chemieunterricht (AHS SEK 2)** – ohne eigenen Server, ohne Login und ohne Installation. Zuhörer:innen oder Schüler:innen scannen den QR-Code am Beamer, führen am eigenen Smartphone eine verteilte Messung oder Teilchensimulation durch und senden ihr Ergebnis per Klick an die Leinwand, wo sich in Echtzeit ein gemeinsamer wissenschaftlicher Graph aufbaut.

🚀 **Direkt im Browser starten:**\
👉 **<https://ekerzendorfer.github.io/CROWD_LAB/>**

*100 % kostenlos · keine Registrierung · DSGVO-konform (anonyme Zahlenwerte über EU-Server Belgien) · 100 % offlinefähige QR-Code-Generierung · integrierte Bühnen-Lebensversicherung (Demo-Schwarm).*

---

## 🌟 Die zwei Live-Module

Aus isolierten Einzelmessungen im Saal wächst binnen 30 Sekunden eine gestochen scharfe Titrationskurve einer **unbekannten schwachen einprotonigen Säure** ($20{,}0\,\text{mL}$, $c = 0{,}10\,\text{mol/L}$ mit $0{,}10\,\text{mol/L}\,\text{NaOH}$):

- **Exakte Chemie:** Berechnet jeden pH-Wert deterministisch über die vollständige Ladungsbilanz inklusive Eigendissoziation des Wassers ($K_w = 10^{-14}$) und kleinem, realistischem Messrauschen.
- **7 kuratierte Säuren (abgestimmt auf `TITRATIONSTOOL` & `SAEUREN_LAB`):**\
  *Chloressigsäure* ($pK_a = 2{,}87$), *Ameisensäure* ($3{,}75$), *Milchsäure* ($3{,}86$), *Benzoesäure* ($4{,}20$), *Essigsäure* ($4{,}76$), *Propionsäure* ($4{,}87$) und *Pyridiniumchlorid* ($5{,}23$, Kationsäure).
- **4-stufiger Vortrags-Spannungsbogen am Beamer:**
  1. Äquivalenzpunkt ($V_{\text{ÄP}}$) aus den Saaldaten schätzen.
  2. Halbäquivalenzpunkt ($V_{\text{HÄP}}$) einzeichnen und $pK_{a,\text{Crowd}}$ mitteln.
  3. **Säure-Detektiv:** Rangliste aller 7 Säuren nach Abstand $|\Delta pK_a|$ (zeigt auch realitätsnahe enge Kandidatenpaare wie Ameisen-/Milchsäure oder Essig-/Propionsäure).
  4. **Auflösung + Theoriekurve** über die gesammelten Messpunkte legen.
- **Echtlabor-Modus:** Per Schalter lässt sich die virtuelle Bürette deaktivieren – dann senden Schüler:innen-Gruppen ihre real am Labortisch gemessenen $(V, \text{pH})$-Werte direkt an die gemeinsame Klassenkurve.

### 2. Crowd-Gleichgewicht (MWG-Gerade aus dem Chaos & Le Chatelier)

Widerlegt visuell die hartnäckigste Schüler:innen-Fehlvorstellung ($[A] = [B]$) und macht das Massenwirkungsgesetz ($K = [B]/[A]$) unmittelbar erlebbar:

- **Verteiltes Start-Chaos:** Jedes Smartphone startet mit einer anderen Anfangsmischung $([A]_0, [B]_0)$ (reines Edukt, reines Produkt oder wilde Mischung bei variierender Gesamtteilchenzahl).
- **Kollaps auf die MWG-Gerade:** Nach der animierten Teilchensimulation wandern alle Punkte am Beamer entlang ihrer Bilanzdiagonalen ($[A] + [B] = \text{const.}$) auf eine einzige Ursprungsgerade – deutlich abseits der gestrichelten `50 : 50`-Linie.
- **2. Akt (Le Chatelier):** Ein Klick am Beamer auf **„Temperatur erhöhen ($T_2$)“** synchronisiert alle verbundenen Handys automatisch auf Phase 2; die gesamte Punktwolke kippt geschlossen auf die neue Gleichgewichtskonstante $K_2$ (wahlweise exothermes oder endothermes Szenario).

---

## 🏫 Funktionen für Vortrag & Klassenzimmer

- **Zwei klare Rollen:** 16:9-**Beamer-Cockpit** für Lehrkräfte/Vortragende und einhändige Mobile-First-**Teilnehmeransicht** (`?join=RAUMCODE`), die beim QR-Scan sofort im laufenden Modul startet.
- **Vollbild-QR-Code:** 100 % offline generiert (`qrcode`-Paket) – ein Klick vergrößert den Code samt Raum-Code für große Hörsäle.
- **Bühnen-Lebensversicherung (Taste `S` / „Demo-Schwarm +25“):** Lässt bei totem Saal-WLAN realistische Messwerte animiert einströmen, damit ein Vortrag niemals stockt.
- **CSV-Export & Nahtlose Vertiefung:** 1-Klick-Export aller gesammelten Daten sowie direkte Weiterführungs-Buttons zu `TITRATIONSTOOL`, `SAEUREN_LAB` und `EQUILIB_LAB`.

---

## 🛠️ Technik & Datenschutz

- **Stack:** React, TypeScript, Vite, Tailwind CSS, `qrcode` (Offline-SVG), Service Worker (`public/sw.js` mit `NetworkOnly` für externe Hosts), isolierter `localStorage` (`crowd_lab_*`).
- **Serverloser Echtzeit-Briefkasten:** Reine REST- (`POST`/`PUT`/`DELETE`) und `EventSource`-Anbindung (SSE mit automatischem Polling-Fallback) an eine kostenlose Firebase Realtime Database auf EU-Servern (`europe-west1`, Belgien) – **ohne** schweres Firebase-SDK und ohne Übertragung personenbezogener Daten.
- **Datenbasis:** [`public/crowd_lab_db.json`](public/crowd_lab_db.json) enthält die 7 Säuren samt exakten Referenzpunkten sowie die Gleichgewichts-Szenarien.

```bash
# Abhängigkeiten installieren
npm install --legacy-peer-deps

# Lokalen Entwicklungsserver starten
npm run dev

# Produktions-Build erstellen (Ausgabe in ./dist)
npm run build
```

---

## 🔗 Teil der Chemie-App-Suite

- **Live-Experimente & Simulationen:** [CROWD-LAB](https://ekerzendorfer.github.io/CROWD_LAB/) · [EQUILIB_LAB](https://ekerzendorfer.github.io/EQUILIB_LAB/) · [TITRATIONSTOOL](https://ekerzendorfer.github.io/TITRATIONSTOOL/) · [SAEUREN_LAB](https://ekerzendorfer.github.io/SAEUREN_LAB/) · [PROTEINLABOR](https://ekerzendorfer.github.io/PROTEINLABOR/)
- **Mobile-First Trainings-Apps:** [SALZ-COACH](https://ekerzendorfer.github.io/SALZCOACH_MOBILE/) · [QUANTEN-COACH](https://ekerzendorfer.github.io/QUANTENCOACH_MOBILE/) · [MOLEKÜL-COACH](https://ekerzendorfer.github.io/MOLEKUEL_COACH/) · [ORGANIK-COACH](https://ekerzendorfer.github.io/ORGANIK_COACH/)
- **Gesamtübersicht:** [CHEMIE_KI_LINKS](https://ekerzendorfer.github.io/CHEMIE_KI_LINKS/)

---

## 📄 Lizenz & Autor

Entwickelt von **Mag. Erich Kerzendorfer** für den offenen Einsatz im Chemieunterricht und in der Lehrer:innenfortbildung.
