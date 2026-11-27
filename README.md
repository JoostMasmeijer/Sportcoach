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

Je doet dit één keer. Reken op ongeveer een uur. Werk de stappen in volgorde af.

### Stap 1 — Supabase-project

1. Ga naar **supabase.com** → **Start your project** en log in met GitHub.
2. Klik **New project**:
   - *Name*: `sportcoach`
   - *Database password*: klik **Generate a password** en bewaar het in je
     wachtwoordmanager. Je hebt het in stap 4 nodig.
   - *Region*: **Central EU (Frankfurt)**
   - *Plan*: **Free**
3. Wacht tot het project klaar is (een paar minuten).

### Stap 2 — Inloggen instellen in Supabase

1. **Authentication → Sign In / Providers**: zet **Allow new users to sign up**
   **uit**. Niemand anders kan dan een account aanmaken.
2. **Authentication → Users → Add user → Create new user**: vul je eigen
   e-mailadres in, vink **Auto Confirm User** aan, laat het wachtwoord leeg en
   klik **Create user**.
3. **Authentication → Emails → Templates → Magic Link**: vervang de tekst door:

   ```html
   <h2>Inloggen bij Coach</h2>
   <p>Je inlogcode is: <strong>{{ .Token }}</strong></p>
   <p>Of tik op deze link als je in de browser zit: <a href="{{ .ConfirmationURL }}">inloggen</a></p>
   ```

   en klik **Save**. *Waarom?* Op een iPhone opent een link altijd in Safari,
   niet in de app op je beginscherm. Met de code log je direct in de app in.
4. **Authentication → URL Configuration**:
   - *Site URL*: `https://coach.<jouwdomein>` (je eigen subdomein)
   - *Redirect URLs*: voeg `https://coach.<jouwdomein>/**` toe.

### Stap 3 — Sleutels opzoeken in Supabase

Je hebt vier dingen nodig. Zet ze even in een notitie (niet in een chat):

| Wat | Waar in Supabase | Geheim? |
|---|---|---|
| **Project URL** (`https://xxxx.supabase.co`) | Project Settings → Data API | nee |
| **Project ref** (het `xxxx`-deel van die URL) | idem | nee |
| **Publishable key** (`sb_publishable_…`) | Project Settings → API Keys | nee, beschermd door RLS |
| **Access token** | klik rechtsboven op je avatar → **Account preferences → Access Tokens → Generate new token**, naam `github-deploy` | **ja** |

### Stap 4 — Sleutels in GitHub zetten

In je repository op github.com: **Settings → Secrets and variables → Actions**.

Tabblad **Secrets** → **New repository secret** (geheim, niemand kan ze teruglezen):

| Name | Value |
|---|---|
| `SUPABASE_ACCESS_TOKEN` | het access token uit stap 3 |
| `SUPABASE_DB_PASSWORD` | het databasewachtwoord uit stap 1 |

Tabblad **Variables** → **New repository variable** (niet geheim):

| Name | Value |
|---|---|
| `SUPABASE_URL` | de Project URL |
| `SUPABASE_PROJECT_REF` | de project ref |
| `SUPABASE_PUBLISHABLE_KEY` | de publishable key |

### Stap 5 — GitHub Pages aanzetten

1. In je repository: **Settings → Pages**.
2. Bij *Build and deployment → Source* kies je **GitHub Actions**.

### Stap 6 — Je eigen subdomein (TransIP)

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

### Stap 7 — Eerste keer uitrollen

1. In je repository: **Actions** → links **Backend (Supabase)** → **Run workflow**.
   Dit maakt de database-tabellen aan.
2. Daarna **Actions → App (GitHub Pages) → Run workflow**.
3. Open `https://coach.<jouwdomein>` op je iPhone in **Safari** → deelknop →
   **Zet op beginscherm**. Open de app vanaf je beginscherm en log in met je
   e-mailadres en de code uit de e-mail.

---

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
     `https://<project-ref>.supabase.co/functions/v1/polar-auth/callback`
     (je project-ref uit stap 3 van de installatie)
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
| `APP_URL` | `https://coach.<jouwdomein>` (zonder `/` aan het eind) |

**C. De dagelijkse sync aanzetten**

De database roept elke ochtend de sync aan. Daarvoor heeft hij twee waarden nodig
uit de *Vault* (de kluis van Supabase):

1. Zoek in Supabase **Project Settings → API Keys → Secret keys** de sleutel
   `default` en kopieer hem (begint met `sb_secret_…`). Deze sleutel is
   **geheim**: plak hem nergens anders dan in de Vault.
2. Ga naar **Integrations → Vault** (of *Database → Vault*) → **Add new secret**:
   - *Name* `project_url` — *Secret* je Project URL (`https://xxxx.supabase.co`)
   - *Name* `secret_key` — *Secret* de geheime sleutel uit stap 1

**D. Uitrollen en koppelen**

1. GitHub → **Actions → Backend (Supabase) → Run workflow** (en wacht op het groene vinkje).
2. Open de app → **Instellingen → Koppel Polar**. Je gaat naar Polar Flow, logt in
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
