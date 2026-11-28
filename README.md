# Coach

Een persoonlijke hardloop-coach-app voor één gebruiker. De app haalt trainingen
automatisch uit Polar, rekent ze door met vaste regels en laat alles overzichtelijk
zien op je telefoon. Via een eigen Claude-connector kan een AI-coach in de
Claude-app meekijken in je data.

> **Deze repository is openbaar.** Er staat hier geen enkele persoonlijke gegeven
> in: geen trainingen, geen gezondheidsinformatie, geen coachprofiel en geen
> wachtwoorden. Al die dingen staan alleen in je eigen Supabase-database of in
> de geheime instellingen van Supabase en GitHub.

---

## Hoe het werkt

```
 Polar-horloge ──sync──▶ Polar Flow ──melding──▶ Supabase (Frankfurt)
                                                   │  database + functies
 Telefoon (app op beginscherm) ◀──────────────────┤
 Claude-app (coach) ◀──── Claude-connector ───────┘
```

| Onderdeel | Waar | Kosten |
|---|---|---|
| De app (schermen) | GitHub Pages, op je eigen subdomein | gratis |
| Database, inloggen, achtergrondtaken | Supabase, regio Frankfurt (EU) | gratis plan |
| Trainingsdata | Polar AccessLink | gratis |
| Weer | Open-Meteo (alleen de coördinaten van je woonplaats) | gratis |

## Waar staat mijn data?

Alles staat in je Supabase-project in Frankfurt. Alleen jij kunt erbij: elke
tabel is afgeschermd met *Row Level Security* (de database controleert bij elke
vraag of de data van jou is). Wachtwoorden en sleutels van Polar staan in een
afgeschermd deel van de database waar de app zelf niet bij kan, alleen de
achtergrondfuncties.

---

## Eenmalige installatie

**Al gedaan (via de Supabase-API):** het Supabase-project in Frankfurt, alle
tabellen met beveiliging, de dagelijkse sync, de achtergrondfuncties, en de
inlog-instellingen: nieuwe aanmeldingen staan uit en je account bestaat al.
De openbare Supabase-gegevens (adres en *publishable key*) staan in
`.env.production`. Die zijn bedoeld om openbaar te zijn; de beveiliging zit in de
database zelf.

Wat je zelf nog doet:

### Stap 1 — GitHub Pages aanzetten

1. Ga naar je repository op github.com → **Settings → Pages**.
2. Kies bij *Build and deployment → Source* de optie **GitHub Actions**.
3. Ga naar **Actions → App (GitHub Pages) → Run workflow → Run workflow**.
   Na een paar minuten staat de app op `https://<jouw-github-naam>.github.io/Sportcoach/`.

### Stap 2 — Je eigen subdomein (TransIP)

Doe eerst **6a**: dat voorkomt dat iemand anders je subdomein op GitHub kan claimen.

**6a. Domein verifiëren bij GitHub**

1. Op github.com: klik rechtsboven op je avatar → **Settings → Pages**
   (dit is je *account*-instelling, niet die van de repo).
2. Klik **Add a domain**, vul je hoofddomein in (bijv. `voorbeeld.nl`) en klik **Add domain**.
3. GitHub toont een TXT-record: een naam die begint met
   `_github-pages-challenge-` en een waarde (een lange code). Laat dit scherm open.
4. Log in op **transip.nl** → **Controlepaneel → Domeinen** → klik je domein →
   tabblad **DNS**.
5. Klik **Record toevoegen** (of het plusje onderaan de DNS-lijst):
   - *Naam*: `_github-pages-challenge-<jouw-github-naam>` (precies wat GitHub
     toont, **zonder** je domeinnaam erachter)
   - *TTL*: 1 uur
   - *Type*: **TXT**
   - *Waarde*: de code van GitHub
6. Klik **Opslaan** en daarna in GitHub op **Verify**. Lukt het niet meteen,
   wacht dan 15–30 minuten en probeer opnieuw.

**6b. Subdomein naar GitHub laten wijzen**

1. In TransIP, dezelfde DNS-pagina → **Record toevoegen**:
   - *Naam*: `coach`
   - *TTL*: 1 uur
   - *Type*: **CNAME**
   - *Waarde*: `<jouw-github-naam>.github.io.` (in kleine letters, **mét** de
     punt aan het eind)
2. Klik **Opslaan**.
3. In je repository: **Settings → Pages → Custom domain**: vul
   `coach.<jouwdomein>` in en klik **Save**. GitHub controleert de DNS; dat kan
   tot een uur duren.
4. Zodra de controle groen is: vink **Enforce HTTPS** aan. (Is het vakje
   grijs, dan maakt GitHub nog een certificaat aan; probeer het later nog eens.)

### Stap 3 — Wachtwoord kiezen en de app op je iPhone zetten

1. Open de app in **Safari** op je iPhone (je subdomein, of tijdelijk het
   github.io-adres uit stap 1).
2. Tik **Wachtwoord instellen of vergeten**, vul je e-mailadres in en tik **Stuur link**.
3. Open de e-mail *Reset Your Password* (van Supabase; kijk ook in spam) en tik op
   de link. Laat je iPhone een sterk wachtwoord voorstellen en sla het op.
4. Tik in Safari op de deelknop → **Zet op beginscherm**.
5. Open Coach vanaf je beginscherm en log in. Je iPhone vult het wachtwoord in met Face ID.

*Waarom een wachtwoord en geen inlogcode per e-mail?* Het gratis plan van
Supabase laat het e-mailsjabloon niet aanpassen, en een link uit een e-mail
opent op de iPhone altijd in Safari, niet in de app op je beginscherm.

### Optioneel — backend automatisch uitrollen vanuit GitHub

Database- en functiewijzigingen kunnen ook automatisch vanuit GitHub worden
uitgerold. Zet daarvoor onder **Settings → Secrets and variables → Actions →
Secrets** twee geheimen: `SUPABASE_ACCESS_TOKEN` (Supabase → avatar → *Account
preferences → Access Tokens*) en `SUPABASE_DB_PASSWORD` (je databasewachtwoord).
Zonder die geheimen slaat de workflow *Backend (Supabase)* zichzelf netjes over.

## Een nieuwe versie uitrollen

Elke wijziging die in de `main`-branch komt, wordt automatisch uitgerold:
de app via **App (GitHub Pages)**, de database en functies via
**Backend (Supabase)**. Je ziet de voortgang onder **Actions**. Een groen
vinkje betekent dat het gelukt is. Wil je handmatig opnieuw uitrollen: kies de
workflow onder **Actions** en klik **Run workflow**.

## Polar koppelen (eenmalig)

**A. Een Polar-"app" aanmaken** (zo weet Polar dat jouw Coach je data mag ophalen)

1. Ga naar **admin.polaraccesslink.com** en log in met je gewone Polar Flow-account.
2. Accepteer de voorwaarden en klik op **Create client** (of *Add client*).
3. Vul in:
   - *Application name*: `Coach (persoonlijk)`
   - *Website / Contact*: je subdomein `https://coach.<jouwdomein>` en je eigen e-mailadres
   - *Authorization callback domain / Redirect URL*:
     `https://sruiptfkbrndzcgrhreq.supabase.co/functions/v1/polar-auth/callback`
   - Vink bij de gegevens alles aan wat je wilt delen: in elk geval **trainingen
     (exercises)**, **slaap (sleep)** en **Nightly Recharge**.
4. Klik **Create**. Polar toont een **Client ID** en een **Client secret**.
   Het secret is geheim: zet het direct in stap B en bewaar het in je wachtwoordmanager.

**B. Sleutels in Supabase zetten**

In Supabase: **Edge Functions → Secrets** (of *Project Settings → Edge Functions*),
en voeg toe (*Add new secret*):

| Key | Value |
|---|---|
| `POLAR_CLIENT_ID` | de Client ID van Polar |
| `POLAR_CLIENT_SECRET` | het Client secret van Polar |

(`APP_URL` en de kluis-waarden voor de dagelijkse sync staan er al.)

**C. Koppelen**

1. Open de app → **Instellingen → Koppel Polar**. Je gaat naar Polar Flow, logt in
   en klikt op toestaan. Je komt vanzelf terug in de app met de melding
   *Polar is gekoppeld*.
3. Vul in dezelfde pagina je HRmax, zones, easy-hartslag, voetbaldagen en
   locatie in en klik **Instellingen opslaan**.

Goed om te weten:
- Polar levert via deze koppeling alleen trainingen van **na het koppelen** en
  maximaal **30 dagen** terug. Oudere trainingen komen uit de eenmalige import
  van je Polar Flow-export.
- Nieuwe trainingen komen binnen zodra je horloge synchroniseert met Polar Flow.
  Mocht er een melding gemist worden, dan haalt de dagelijkse sync hem alsnog op.

## Polar-koppeling vernieuwen

Een koppeling is ongeveer een jaar geldig. In **Instellingen → Polar-koppeling**
zie je tot wanneer, en ruim van tevoren verschijnt een waarschuwing. Vernieuwen:
klik **Ontkoppelen** en daarna **Koppel Polar**. Je opgeslagen trainingen blijven
gewoon bewaard. Wil je de koppeling helemaal intrekken, dan kan dat ook in Polar
Flow via *account.polar.com*.

## Alles exporteren

*(Volgt in mijlpaal 9.)*

---

## Voor ontwikkelaars

```bash
npm install
cp .env.example .env.local   # vul je eigen Supabase-URL en publishable key in
npm run dev                  # lokale ontwikkelserver
npm test                     # unit tests + database/RLS-tests (PGlite, fictieve data)
npm run build
```

- Frontend: Vite + React + TypeScript, `src/`.
- Database: `supabase/migrations/` (Postgres, RLS op alle tabellen).
- Edge Functions: `supabase/functions/` (Deno).
- Gedeelde rekenregels: `supabase/functions/_shared/core/` (gebruikt door app én functies).
- Tests gebruiken uitsluitend verzonnen data.
