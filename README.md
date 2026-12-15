# Mijn mailtaken

Een klein takendashboard dat de inbox van Gmail en Outlook/Hotmail omzet in taken: wat vandaag zeker moet, wat deze week kan en wat ter info is. Taken afvinken en eigen taken toevoegen (bv. voor werkmail die niet gekoppeld is).

Draait als Claude-artifact (`index.html`) en gebruikt de artifact-capabilities:

- `mcp`: leest Gmail (`search_threads`) en Microsoft 365 (`outlook_email_search`) met de connectors van de kijker, enkel lezen
- `sample`: Claude sorteert de mails in Vandaag / Deze week / Info (met eenvoudige trefwoordsortering als terugval)
- `db`: afgevinkte taken (`done/`) en eigen taken (`tasks/`)
- `desktop`: installeerbaar als desktop-app vanuit de Claude-app

De app verstuurt, verplaatst of verwijdert nooit mails. Er staat geen mailinhoud of persoonlijke data in deze repo.

Onderaan de pagina kan je het adres van je to-do-app bewaren ("Koppeling met je to-do-app", in `prefs/todo`
van de pagina zelf, niet in deze repo). Dan staat bij elke open taak "Naar to-do-app": die opent
`<adres>/#nieuw=<taak>`, met `&tegen=JJJJ-MM-DD` erbij als de mail een deadline heeft. Een app die dat begrijpt
(Vandaag), zet de taak klaar in haar invoerveld, met de deadline als "uiterlijk …".

De app draait alleen als Claude-artifact. Los online zetten kan niet zomaar: ze leest je mail met de
connectors van Claude en laat Claude sorteren, en buiten Claude bestaan die niet. Een losse versie heeft
eigen toegang tot Gmail en Outlook nodig (een app-registratie bij Google en bij Microsoft, door de eigenaar
van de mailboxen) en een eigen sleutel voor het sorteren.
