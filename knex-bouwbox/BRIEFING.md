# Briefing: K'NEX Bouwbox-app (versie 2, na de technische proef)

December 2026. Versie 1 was de oorspronkelijke briefing. Deze versie voegt toe wat de proef heeft
aangetoond, een kritische vergelijking met LEGO Builder, en een aangepast plan.

## Doel

Eén app voor de K'NEX-boekjes van het gezin, die aan de bouwtafel prettig werkt: boekje openen in
twee tikken, op de bladzijde waar je was, ook zonder internet. Kinderen gebruiken hem zelf: grote
knoppen, weinig tekst. Hobbyproject, geen App Store, €0.

## Wat de proef heeft aangetoond

| Vraag | Uitkomst | Gevolg |
| --- | --- | --- |
| Mag de app de PDF's van basicfun.com ophalen (CORS)? | **Ja.** 20 van de 21 links sturen `Access-Control-Allow-Origin: *`. Een preflight (OPTIONS) wordt geweigerd, dus de app doet een kale GET. | Geen proxy nodig. De app haalt het boekje één keer op en bewaart het. |
| Werkt een eigen proxy als reserve? | **Slecht.** De HTML-pagina's van basicfun.com blokkeren servers (Cloudflare "you have been blocked"). | Geen proxy bouwen. Reserve is "Kies de PDF zelf" (via Bestanden). |
| Kloppen de links? | 1 dode link: Swing Ride (knex.parts) verwijst nu naar de homepage. | Gemarkeerd in de catalogus. Links later af en toe controleren. |
| Hoe groot zijn de boekjes? | 1,5 tot 17 MB, samen ongeveer 140 MB. | Past ruim; per apparaat alleen de boekjes die je opent. |
| Opslag op iOS | Volgens WebKit en MDN krijgt een beginscherm-app hetzelfde quotum als Safari (tot ongeveer 60% van de schijf sinds iOS 17), en geldt de 7-dagenregel voor opruimen niet. Blijvende opslag (`persist()`) kent iOS toe op basis van "staat op het beginscherm". **Nog niet op een echte iPhone gemeten.** | De app heeft een Opslag-check die dit op het apparaat zelf laat zien. Eerste test op de iPhone. |
| Vlot bladeren in grote PDF's | Boekje van 17 MB opent in ongeveer 2 s; de volgende en vorige pagina worden vooraf getekend. De iOS-canvaslimiet (16,7 Mpx) wordt bewaakt, ook bij maximaal inzoomen. | Geen probleem op een recent apparaat. Op een oude iPad nog testen. |
| Scherm blijft aan | Werkt in Safari sinds iOS 16.4, maar in een beginscherm-app pas sinds **iOS 18.4**. | iPhones en iPads van het gezin op iOS 18.4 of nieuwer zetten. |
| Modellen en pagina's uit het boekje halen | **Ja, automatisch.** De inhoudsopgave is echte tekst. Getest op alle 20 boekjes: bij alle 10 boekjes met meerdere modellen komt er een correcte lijst uit (9 tot 15 modellen, met pagina's). De andere 10 zijn achtbanen, uitlegboekjes en sets met één model, zonder inhoudsopgave. | Open vraag 6 beantwoord: niet zelf invoeren. Wel later een naam of pagina kunnen corrigeren. |

## Kritisch: kan dit werken zoals LEGO Builder?

**Gedeeltelijk, en dat is prima, zolang we eerlijk zijn over de verschillen.**

1. **LEGO Builder is gebouwd op digitale bouwbestanden, wij op gedrukte pagina's.** LEGO toont per
   stap één beeld met precies de onderdelen van die stap, en een 3D-model. Een K'NEX-pagina bevat
   3 tot 7 stappen op een liggend vel. Losse stappen herkennen vraagt beeldherkenning; dat doen we
   niet. De app wordt dus "een heel goede boekjeslezer", geen stap-voor-stap-bouwer.
2. **Op een telefoon rechtop is een liggende pagina piepklein.** Dit was het grootste
   bruikbaarheidsprobleem in de proef. Oplossing, al gebouwd: op een staande telefoon toont de app
   elke pagina in twee helften, schermvullend in hoogte; ▶ gaat eerst naar de rechterhelft. Op een
   **iPad liggend** past een hele pagina scherp in beeld en voelt het al als een echte app.
   Advies: de iPad als hoofdapparaat aan de bouwtafel, de telefoon als reserve.
3. **"70 modellen" betekent niet 70 bouwinstructies.** In de "70 Model"-boekjes staan 14 à 15
   modellen stap voor stap. De rest staat er alleen als foto ("Building Ideas"), met een verwijzing
   naar knex.com/instructions, een site die niet meer zo bestaat. Kinderen verwachten anders. De app
   meldt het op die pagina's ("alleen als foto, zonder stappen").
4. **De vintage koffer is het lastigste geval.** Boekjes uit 1995 staan niet bij Basic Fun. De
   K'NEX User Group heeft een archief, de rest is zoeken. "Eigen PDF toevoegen" is daarom geen
   bijzaak maar een kernfunctie.
5. **Denk in boekjes en modellen, niet in sets.** De koffer is gemengd; kinderen vragen "wat gaan
   we bouwen?", niet "welke set hebben we?". Voorstel: maak boekjes en modellen de kern, en sets
   een label om boekjes te groeperen. Dat maakt het datamodel en de kindermodus eenvoudiger.
6. **"Wat kan ik bouwen?" via een onderdelenlijst is veel werk.** Honderden onderdelen tellen doet
   niemand twee keer. Lichter alternatief: per model "gelukt" of "onderdelen tekort" aantikken. Na
   een paar weken weet de app vanzelf welke modellen met jullie koffer lukken.
7. **Synchronisatie is minder nodig dan het lijkt.** De catalogus is op elk apparaat hetzelfde. Een
   bladwijzer per apparaat is aan de bouwtafel meestal juist goed. Eerst "delen via bestand"
   (AirDrop), pas een backend als dat echt tekortschiet.
8. **Offline is een echte plus boven LEGO Builder,** dat een vaste internetverbinding vraagt.

## Keuzes in de proefversie

- **PWA**, React + TypeScript + Vite, dezelfde opzet als Sportcoach. pdf.js (legacy-build, ook voor
  oudere iPads), Dexie (IndexedDB) voor boekjes én PDF's, eigen service worker die de hele app bij
  het eerste bezoek bewaart.
- **Geen externe diensten.** pdf.js-hulpbestanden worden zelf gehost. Geen fonts of CDN's.
- **Hosting:** GitHub Pages vanuit een eigen, openbare repository, gratis en met https, net als
  Sportcoach. De code bevat geen persoonlijke data en geen PDF's.
- **Android** werkt ook (installeren gaat daar zelfs makkelijker); geen extra werk.

## Aangepaste fases

**Fase 1: bruikbare lezer (grotendeels klaar in proefversie 0.1)**

- [x] Installeerbaar, eigen icoon, schermvullend
- [x] Catalogus doorzoeken; boekje met één tik openen
- [x] Boekje één keer ophalen, daarna offline
- [x] Lezer: vegen, knijpzoomen, dubbeltik, halve pagina's op de telefoon, scherm blijft aan
- [x] Bladwijzer per boekje, "Verder bouwen" op het beginscherm
- [x] Modellen automatisch uit de inhoudsopgave, met springen naar een model
- [x] Eigen PDF of link toevoegen
- [x] Opslag-check
- [ ] Online zetten op een eigen adres en testen op iPhone en iPad
- [ ] Sets als label, import uit het prototype (één set met vijf boekjes, die allemaal in de catalogus staan)

**Fase 2: LEGO-gevoel**

- Per model: niet begonnen, bezig, gelukt (met datum en foto), onderdelen tekort
- Kindermodus: tegels met het plaatje van elk model (de eerste pagina van het model), geen verwijderknoppen
- Modelnaam of pagina corrigeren; model zelf toevoegen bij boekjes zonder inhoudsopgave
- Delen tussen apparaten via een bestand (AirDrop)
- Overzicht: boekjes, modellen gebouwd

**Fase 3: ooit**

- "Wat lukt met onze koffer?" op basis van gelukt / onderdelen tekort
- Synchronisatie of samen bouwen op twee apparaten (vraagt een backend)
- Streepjescode scannen

## Open vragen

- [ ] Eigen repository `knex-bouwbox` (openbaar, voor gratis GitHub Pages) aanmaken en de code daarheen verhuizen?
- [ ] Draaien de iPhones en iPads van het gezin iOS 18.4 of nieuwer (voor "scherm blijft aan")?
- [ ] Welke boekjes horen bij de vintage koffer? Weet iemand de oorspronkelijke sets?
- [ ] Blijft het prototype in gebruik na de import?

## Bronnen

- [WebKit: Updates to Storage Policy](https://webkit.org/?p=14403)
- [MDN: Storage quotas and eviction criteria](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)
- [WebKit bug 254545: Wake Lock in Home Screen Web Apps](https://bugs.webkit.org/show_bug.cgi?id=254545)
- [firt.dev: iOS PWA compatibility](https://firt.dev/notes/pwa-ios/)
- [Basic Fun: K'NEX-instructies](https://www.basicfun.com/knex-instructions/)
