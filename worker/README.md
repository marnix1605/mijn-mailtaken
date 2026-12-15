# Mijn mailtaken, los op Cloudflare

Dezelfde takenlijst als de Claude-versie (`../index.html`), maar als gewone app op
`https://mailtaken.todo-4821.workers.dev`, ook op je gsm. Ze leest de inbox van Gmail en Outlook/Hotmail
(enkel lezen) en zet de mails in Vandaag, Deze week en Ter info. Afvinken, eigen taken en de knop
"Naar to-do-app" (met de deadline erbij) werken zoals in de Claude-versie.

Verschillen met de Claude-versie:

- **Sortering met trefwoorden**, niet door Claude (`src/sort.js`). Een deadline telt als er een woord als
  vervaldatum, uiterlijk, ten laatste, tegen of deadline vlak voor de datum staat.
- **Eigen toegang tot je mail**: je koppelt Gmail en Outlook/Hotmail één keer in de app. Gmail vraagt
  **één keer per week opnieuw aanmelden** (Google laat een niet-gekeurde app maar 7 dagen toe); de app zegt
  dan "Gmail: opnieuw aanmelden" en één tik volstaat. Outlook/Hotmail blijft gekoppeld.
- **Enkel jij**: aanmelden met je sleutel (`OWNER_KEY`), één keer per toestel via
  `https://mailtaken.todo-4821.workers.dev/#sleutel=<sleutel>`.
- **Ochtendmelding** (Ochtendmelding onderaan, standaard 7u30): elke ochtend een melding op je gsm met de taken
  voor vandaag die nog open staan, en een seintje als Gmail of Outlook opnieuw aanmelden vraagt. Zet ze aan op de
  gsm waar je ze wil krijgen (best de app op het beginscherm, zie "Op je gsm zetten"). Geen extra geheimen nodig:
  de app maakt haar eigen sleutels voor meldingen (`src/push.js`, `src/morning.js`).
- Mails worden niet bewaard, alleen enkele minuten onthouden. Bewaard (in één Durable Object): de
  aanmeldingen bij Google en Microsoft, wat je afvinkte (60 dagen), eigen taken en het adres van je to-do-app.

## Eén keer instellen

Gebruik overal hetzelfde adres: `https://mailtaken.todo-4821.workers.dev`.

### 1. Google (voor Gmail)

1. Ga naar <https://console.cloud.google.com>, meld aan met je Gmail-account en maak een nieuw project,
   bv. "Mijn mailtaken".
2. **APIs en services → Bibliotheek**: zoek "Gmail API" en klik op **Inschakelen**.
3. **Google Auth Platform** (OAuth-toestemmingsscherm): app-naam "Mijn mailtaken", je eigen e-mailadres,
   doelgroep **Extern**. Laat de app in **Testen** staan. Voeg bij **Doelgroep → Testgebruikers** je eigen
   Gmail-adres toe.
4. **Clients → Client maken**: type **Webapplicatie**. Bij **Geautoriseerde omleidings-URI's**:
   `https://mailtaken.todo-4821.workers.dev/auth/gmail/callback`
5. Bewaar de **Client-ID** en het **Clientgeheim**.

Bij het koppelen toont Google "Google heeft deze app niet geverifieerd": dat klopt, het is je eigen app.
Klik op **Doorgaan**.

### 2. Microsoft (voor Outlook/Hotmail)

1. Ga naar <https://entra.microsoft.com> (of <https://portal.azure.com>) en meld aan met je
   Hotmail/Outlook-account.
2. **App-registraties → Nieuwe registratie**: naam "Mijn mailtaken", ondersteunde accounttypen
   **Alleen persoonlijke Microsoft-accounts**, omleidings-URI type **Web**:
   `https://mailtaken.todo-4821.workers.dev/auth/hotmail/callback`
3. Bewaar de **Toepassings-id (client-id)**.
4. **Certificaten en geheimen → Nieuw clientgeheim** (24 maanden). Bewaar de **Waarde** meteen: die toont
   Microsoft maar één keer. Zet in je agenda dat je het na 2 jaar vernieuwt.
5. **API-machtigingen → Een machtiging toevoegen → Microsoft Graph → Gedelegeerde machtigingen**:
   `Mail.Read`.

### 3. Cloudflare

1. **Workers en Pages → Maken → Een opslagplaats importeren**: kies `marnix1605/mijn-mailtaken`.
   Projectnaam `mailtaken`, **hoofdmap (root directory)** `worker`, implementatieopdracht `npx wrangler deploy`.
2. Bij de Worker **mailtaken → Instellingen → Variabelen en geheimen**, telkens als **Geheim**:

   | Naam | Waarde |
   | --- | --- |
   | `OWNER_KEY` | een lange willekeurige sleutel (minstens 16 tekens) |
   | `GOOGLE_CLIENT_ID` | Client-ID van stap 1 |
   | `GOOGLE_CLIENT_SECRET` | Clientgeheim van stap 1 |
   | `MS_CLIENT_ID` | Toepassings-id van stap 2 |
   | `MS_CLIENT_SECRET` | Waarde van het clientgeheim van stap 2 |

3. Open `https://mailtaken.todo-4821.workers.dev/#sleutel=<OWNER_KEY>` en tik op **Gmail koppelen** en
   **Outlook/Hotmail koppelen**.

Wat nog niet is ingesteld, toont de app als "nog niet ingesteld"; de rest werkt al.

## Code

- `src/worker.js`: de Worker en de Durable Object `Store` (aanmelden, koppelen, mails lezen, opslag)
- `src/mail.js`: aanmelden bij Google en Microsoft (OAuth 2.0) en de mails lezen (Gmail API, Microsoft Graph)
- `src/sort.js`: de trefwoorden en deadlines
- `src/morning.js` en `src/push.js`: wanneer de ochtendmelding vertrekt, wat ze zegt, en Web Push zonder bibliotheken
- `public/`: de pagina (`app.js`, `app.css`), iconen en de uitleg "Op je gsm zetten" (`installeer.js`, gedeeld
  met de andere apps)

## Testen

```sh
npm install
bash test/ci.sh     # regels (test/sort.test.mjs) + in een browser (test/e2e.cjs)
```

`test/e2e.cjs` speelt Google en Microsoft na op poort 8799 (aanmelden, tokens, Gmail en Outlook), zodat
alles lokaal getest wordt: koppelen, sorteren, afvinken, eigen taken, de knop naar de to-do-app, Gmail die
na een week opnieuw aanmelden vraagt, de ochtendmelding (een nagebootste gsm ontcijfert ze), ontkoppelen en de beveiliging. In GitHub draait datzelfde script bij
elke pull request (`.github/workflows/tests.yml` in de hoofdmap van de repo). Lokaal schrijft het script
met `CI=true` een `.dev.vars` met testwaarden.
