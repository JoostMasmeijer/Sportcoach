# K'NEX Bouwbox

Een web-app (PWA) voor K'NEX-bouwboekjes: zoek het boekje van je set, open het in de app,
en lees het daarna ook zonder internet. De app onthoudt de bladzijde en vindt de modellen
uit de inhoudsopgave, zodat je met één tik bij "de dinosaurus" bent.

## Wat werkt (proefversie 0.1)

- Catalogus met 21 officiële boekjes, zoeken op naam of setnummer.
- Boekje openen: één keer ophalen bij Basic Fun, daarna offline (IndexedDB).
- Lezer: vegen of ◀ ▶, knijpen om te zoomen, dubbeltik, scherm blijft aan.
- Telefoon rechtop: elke liggende pagina in twee helften, schermvullend.
- Bladwijzer per boekje; "Verder bouwen" op het beginscherm.
- Modellenlijst uit de inhoudsopgave (werkt bij 10 van de 20 boekjes; de rest heeft er geen).
- Eigen PDF toevoegen, of een link plakken.
- Opslag-check: is de app geïnstalleerd, blijft de opslag bewaard, hoeveel ruimte.

Nog niet: sets en import uit het prototype, sync tussen apparaten, eigen modellen invoeren.

## Lokaal draaien

```bash
npm install
npm run dev        # http://localhost:5173, ook op je telefoon via het adres dat Vite toont
npm test
npm run build && npm run preview   # productieversie met service worker
```

Op je iPhone via hetzelfde wifi-netwerk werkt de app, maar **niet offline en niet installeerbaar**:
service workers vragen https. Voor de echte test op de iPhone moet de app online staan (zie hieronder).

## Online zetten (GitHub Pages, net als Sportcoach)

1. Zet deze map in een eigen repository, bijvoorbeeld `knex-bouwbox`, met `.github/workflows/deploy.yml`.
2. Repository → Settings → Pages → Source: **GitHub Actions**.
3. Push naar `main`. De app staat dan op `https://<gebruiker>.github.io/knex-bouwbox/`.

GitHub Pages is gratis voor openbare repositories. In deze code staat geen persoonlijke data en geen PDF.

## Testen op de iPhone

1. Open het adres in **Safari** → deel-knop → **Zet op beginscherm**.
2. Open de app vanaf het beginscherm, ga naar Zoeken, open een boekje.
3. Zet de iPhone in vliegtuigmodus, sluit de app helemaal en open hem opnieuw: het boekje moet openen.
4. Kijk bij ⚙︎ (Opslag-check) of "Op het beginscherm" en "Opslag blijvend" groen zijn.
