# Liaison entre le site et Madal One

Contrat d'échange entre www.madalgroup.ci et l'ERP Madal One d'origine (one.madalgroup.ci). État : **préparé côté site, non déployé** ; rien n'est encore développé côté Madal One.

## Principe

- Madal One appelle le site, jamais l'inverse. Aucune adresse de l'ERP n'est ouverte au site ni au public.
- La base du site sert d'intermédiaire : si Madal One est arrêté, les commandes attendent et sont reprises ensuite.
- Madal One n'envoie que le code, le prix public et la disponibilité. **Jamais** le prix d'achat, le CMUP, la marge ni la quantité en stock.
- Une commande du site arrive dans Madal One en **brouillon**. Une personne la valide avant tout bon de livraison.

## Qui décide de quoi

| Donnée | Source |
| --- | --- |
| Prix et disponibilité d'une forme qui a un code | Madal One |
| Nom, photo, description, ordre, visibilité | `/admin` du site |
| Prix et disponibilité d'une forme sans code | `/admin` du site |
| Avancement d'une commande reprise par Madal One | Madal One |

## Message

`POST https://<projet>.supabase.co/functions/v1/liaison-madal-one`, corps JSON en UTF-8.

| En-tête | Valeur |
| --- | --- |
| `Content-Type` | `application/json` |
| `X-Madal-Horodatage` | heure Unix en secondes (écart maximum : 5 minutes) |
| `X-Madal-Signature` | HMAC-SHA256 en hexadécimal minuscule de `horodatage.corps`, avec `MADAL_ONE_SECRET` |

La signature porte sur les octets exacts du corps envoyé.

| Action | Champs | Réponse |
| --- | --- | --- |
| `publier_produits` | `produits` : liste de `code`, `disponibilite`, `prix_fcfa` (facultatif) | `bilan.mis_a_jour`, `bilan.codes_inconnus` |
| `lire_commandes` | aucun | `commandes` : 50 au plus, non encore reprises |
| `accuser_commande` | `numero`, `ref_erp` | `ok` |
| `changer_statut` | `numero`, `statut` | `ok` |

- `disponibilite` : `disponible`, `stock_limite`, `sur_commande`.
- `statut` : `confirmee`, `en_preparation`, `livree`, `annulee`. Une commande livrée ou annulée ne change plus.
- `prix_fcfa` : entier positif ; `null` affiche « Prix sur demande » ; absent, le prix reste inchangé.
- Un seul produit invalide fait refuser tout l'envoi.

| Code | Sens |
| --- | --- |
| 400 | Message invalide, à corriger |
| 401 | Signature ou horodatage refusé |
| 404 / 409 | Commande introuvable / déjà reprise sous une autre référence ou close |
| 500 / 503 | Erreur passagère / secret absent : réessayer plus tard |

## Côté Madal One (à développer)

1. **Code produit.** Ajouter `code_site` dans `produits_meta.json` : ces informations suivent déjà le produit quand on le renomme. Format : majuscules, chiffres et tirets (`POULET-FRAIS`). Seuls les produits qui ont un code sont envoyés.
2. **Prix public.** Utiliser `prix_conseille`. S'il vaut 0, ne pas envoyer `prix_fcfa`.
3. **Disponibilité**, calculée dans l'ERP : stock nul → `sur_commande` ; stock inférieur ou égal au seuil → `stock_limite` ; sinon `disponible`.
4. **Commandes.** Module « commandes clients » de l'avenant n°3. Conserver le numéro `WEB-…` dans la commande et vérifier qu'il n'existe pas déjà avant de créer `CC-…` : un accusé perdu ne doit pas créer de doublon.
5. **Tâche planifiée**, toutes les 5 minutes : envoyer les produits, lire les commandes, créer les brouillons, accuser réception, envoyer les changements de statut.

## Côté site (fait sur la branche)

- Page Distribution : défilé, formes de vente et panier. Prix et disponibilités lus **en direct** dans la base : republier le site à chaque changement de stock consommerait trop de générations Cloudflare.
- Edge Function `commander` : validation, champ piège, limite de 10 commandes par heure et par adresse, email de notification. Les prix sont relus en base, jamais pris au navigateur.
- `/admin` : onglets **Formes et prix** et **Commandes**.

## Mise en service (avec l'accord de MADAL GROUP)

**Page Distribution et panier**, sans attendre Madal One, dans cet ordre (la page ne se génère pas sans la migration) :

1. `supabase db push` (migration `0006`) : chaque produit reçoit une forme « Standard » avec son prix actuel.
2. `supabase functions deploy commander`.
3. Fusion de la branche dans `main`, puis une commande de test.

**Liaison**, ensuite :

1. Saisir les formes de vente et leurs codes, identiques des deux côtés.
2. Régénérer `src/lib/database.types.ts` depuis la base.
3. Générer un secret aléatoire et l'enregistrer des deux côtés, jamais dans un dépôt.
4. `supabase functions deploy liaison-madal-one`.
5. Essai avec un seul produit et une commande de test, puis activation de la tâche planifiée.

## À décider

- Formes réellement vendues pour chaque produit, et leur prix.
- Zones et frais de livraison.
- Personne chargée de valider les commandes dans Madal One.
