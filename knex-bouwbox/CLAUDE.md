# K'NEX Bouwbox — afspraken voor AI-assistenten

- **Wat:** een PWA voor een gezin met K'NEX-sets: bouwboekjes (PDF) bewaren, offline lezen,
  bladwijzer, modellen. Zie `BRIEFING.md` voor doel, bevindingen en fases.
- **Geen persoonlijke gegevens in de repo.** Geen namen, collectie-exports, foto's of notities van het gezin;
  die staan alleen op het apparaat (IndexedDB). Testdata is verzonnen of komt uit openbare boekjes.
- **Geen PDF's in de repo.** De boekjes zijn van Basic Fun; de app linkt naar de bron en bewaart
  alleen een kopie op het apparaat van de gebruiker.
- **Teksten in de app in het Nederlands**, kort, met grote knoppen (min. 48 px): kinderen moeten
  het zelf kunnen. Code en commentaar mogen Engels.
- **Geen externe diensten, CDN's, fonts of analytics.** pdf.js en zijn hulpbestanden komen uit
  `node_modules` en worden zelf gehost (`scripts/copy-pdfjs.mjs`). Kosten: €0.
- **Boekjes ophalen:** basicfun.com stuurt `Access-Control-Allow-Origin: *`, maar weigert een
  preflight (405). Doe dus een kale `GET` zonder eigen headers (ook geen `Range`). Een eigen
  proxy werkt slecht: Cloudflare blokkeert servers op basicfun.com.
- **Logica zonder browser-API's** (`src/lib/contents.ts`, `src/lib/view.ts`, `src/data/catalog.ts`)
  krijgt unit-tests in `tests/`.
- **iOS:** canvas max 16,7 Mpx (`renderRatio`), wake lock werkt in een beginscherm-app pas vanaf
  iOS 18.4, en alleen beginscherm-apps zijn vrijgesteld van het opruimen van opslag.
- `catalogus.csv` en `src/data/catalog.ts` blijven gelijk (test bewaakt dat).
- Draai `npm test` en `npm run build` voor elke commit.
