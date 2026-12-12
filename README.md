# Mijn mailtaken

Een klein takendashboard dat de inbox van Gmail en Outlook/Hotmail omzet in taken: wat vandaag zeker moet, wat deze week kan en wat ter info is. Taken afvinken en eigen taken toevoegen (bv. voor werkmail die niet gekoppeld is).

Draait als Claude-artifact (`index.html`) en gebruikt de artifact-capabilities:

- `mcp`: leest Gmail (`search_threads`) en Microsoft 365 (`outlook_email_search`) met de connectors van de kijker, enkel lezen
- `sample`: Claude sorteert de mails in Vandaag / Deze week / Info (met eenvoudige trefwoordsortering als terugval)
- `db`: afgevinkte taken (`done/`) en eigen taken (`tasks/`)
- `desktop`: installeerbaar als desktop-app vanuit de Claude-app

De app verstuurt, verplaatst of verwijdert nooit mails. Er staat geen mailinhoud of persoonlijke data in deze repo.
