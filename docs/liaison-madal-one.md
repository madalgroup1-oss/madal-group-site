# Liaison entre le site et Madal One

Contrat d'échange entre www.madalgroup.ci et l'ERP Madal One d'origine (one.madalgroup.ci). État : **développé des deux côtés, non déployé** (Madal One : https://github.com/madalgroup1-oss/madal-erp/pull/1). Mise en ligne : `docs/mise-en-service-liaison.md`.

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
| `lire_commandes` | aucun | `commandes` : 50 au plus, non encore reprises, ni livrées ni annulées |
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

## Côté Madal One (fait sur la branche `feat/liaison-site`)

1. **Code produit.** Champ « Code sur le site internet » de la fiche produit. Format : majuscules, chiffres et tirets (`POULET-FRAIS`), unique. Seuls les produits qui ont un code sont envoyés.
2. **Prix public.** Prix conseillé du produit. Sans prix conseillé, `prix_fcfa` n'est pas envoyé et le prix du site reste inchangé.
3. **Disponibilité.** Stock nul (BL en cours déduits) ou produit archivé → `sur_commande` ; stock inférieur ou égal au seuil → `stock_limite` ; sinon `disponible`.
4. **Commandes.** Page « Commandes du site » : brouillon, confirmation, bon de livraison existant, livrée à la facturation. Le numéro `WEB-…` empêche les doublons si un accusé se perd.
5. **Tâche planifiée**, toutes les 5 minutes, active seulement si `MADAL_SITE_URL` et `MADAL_SITE_SECRET` sont renseignés dans le `.env` de Madal One. `MADAL_SITE_SECRET` a la même valeur que `MADAL_ONE_SECRET` côté site.

## Côté site (fait sur la branche)

- Page Distribution : défilé, formes de vente et panier. Prix et disponibilités lus **en direct** dans la base : republier le site à chaque changement de stock consommerait trop de générations Cloudflare.
- Edge Function `commander` : validation, champ piège, limite de 10 commandes par heure et par adresse, email de notification. Les prix sont relus en base, jamais pris au navigateur.
- `/admin` : onglets **Formes et prix** et **Commandes**.

## Mise en service

Étapes, vérifications et retour en arrière : `docs/mise-en-service-liaison.md`.

## À décider

- Formes réellement vendues pour chaque produit, et leur prix.
- Zones et frais de livraison.
- Personne chargée de valider les commandes dans Madal One.

## Commande directe et suivi WhatsApp (28/12/2026, développé, non publié)

- Page `/commande/` : choix des produits, livraison ou retrait, jour souhaité. Même panier et mêmes contrôles que la page Distribution.
- Madal One envoie un lien personnel `https://www.madalgroup.ci/commande/#c=<jeton>` (22 caractères). La partie après `#` n'est jamais transmise au serveur web ; la page la retire de la barre d'adresse et ne l'envoie qu'à la fonction `commander`. La base ne garde que l'empreinte SHA-256 du jeton (`commandes.client_hash`).
- `commander`, action `reconnaitre` : rend le prénom, la commune, le téléphone masqué et les derniers produits (commande non annulée de moins d'un an). `reprendre: true` réutilise les coordonnées côté serveur, sans les afficher.
- `cle_envoi` : le même envoi répété après une coupure rend la commande déjà enregistrée.
- `lire_commandes` rend deux champs de plus par commande : `date_souhaitee` (AAAA-MM-JJ ou vide) et `client_hash` (empreinte ou vide). Madal One compare l'empreinte à celles des jetons qu'il a envoyés pour retrouver la conversation.
- Suivi, éteint par défaut dans Madal One : reçue, confirmée, en route ou prête, livrée (bon de livraison facturé). Uniquement aux clients venus par leur lien, jamais après un STOP, jamais en double. Une annulation n'est pas annoncée : l'équipe appelle.

Choix provisoires, à confirmer par MADAL GROUP (`src/lib/jours.ts`) : commande du jour même avant 12 h ; du lundi au vendredi hors jours fériés à date fixe ; produit « sur commande » proposé dès le jour ouvré suivant.
