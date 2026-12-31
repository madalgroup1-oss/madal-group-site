# Liaison entre le site et Madal One

Contrat d'échange entre www.madalgroup.ci et l'ERP Madal One d'origine (one.madalgroup.ci). État : **développé des deux côtés, non déployé** (Madal One : https://github.com/madalgroup1-oss/madal-erp/pull/1). Mise en ligne : `docs/mise-en-service-liaison.md`.

## Principe

- Madal One appelle le site, jamais l'inverse. Aucune adresse de l'ERP n'est ouverte au site ni au public.
- La base du site sert d'intermédiaire : si Madal One est arrêté, les commandes attendent et sont reprises ensuite.
- Madal One n'envoie que la fiche publique d'un produit, son prix public et sa disponibilité. **Jamais** le prix d'achat, le CMUP, la marge ni la quantité en stock.
- Une commande du site arrive dans Madal One en **brouillon**. Une personne la valide avant tout bon de livraison.

## Qui décide de quoi

| Donnée | Source |
| --- | --- |
| Prix et disponibilité d'une forme qui a un code | Madal One |
| Nom, forme, unité, description, rayon, photo d'un produit créé par Madal One | Madal One, jusqu'à modification dans `/admin` |
| Nom, photo, description d'un produit créé dans `/admin`, ordre | `/admin` du site |
| Mise en vente | Madal One (« Vendre sur le site ») ; `/admin` peut masquer en plus |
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
| `publier_fiches` | `fiches` : toutes les fiches qui ont un code (voir « Catalogue piloté ») | `bilan.etats`, `bilan.photos_attendues`, `bilan.rayons` |
| `envoyer_photo` | `code`, `empreinte`, `contenu` (WebP en base64, 1 Mo au plus) | `etat`, ou `null` si la photo n'était pas attendue |
| `lire_rayons` | aucun | `rayons` : `slug`, `nom` |
| `publier_site` | aucun | `lancee` |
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

Choix de MADAL GROUP du 28/12/2026 (`src/lib/jours.ts`) : commande du jour même avant 15 h (10 h jusqu'au 31/12/2026) ; du lundi au vendredi hors jours fériés à date fixe ; produit « sur commande » proposé dès le jour ouvré suivant.

## Catalogue piloté par Madal One (29/12/2026, développé, non installé)

Base : `0008_catalogue_madal_one.sql`. Madal One : `commandes/catalogue.py`, `ui/catalogue_site.js`.

- L'interrupteur « Vendre sur le site » de la fiche produit crée le code (`Pintade fraîche` → `PINTADE-FRAICHE`). Ce code ne change plus.
- Une fiche porte `code`, `disponibilite`, `prix_fcfa` (facultatif), `creer`, `en_vente`, `cle` (nom en minuscules sans accent), `nom`, `forme`, `unite`, `description`, `famille` (slug du rayon), `photo` (empreinte ou `null`).
- `publier_fiches` remplace `publier_produits`, gardée pour l'ancienne version de Madal One. Une forme créée par Madal One dont le code n'est plus envoyé est retirée de la vente.
- Deux produits de même `cle` sont deux formes d'un seul produit. Un produit et une forme déjà saisis dans `/admin` sous le même nom sont reliés, jamais recréés.
- `creer: false` : produit relié avant l'interrupteur. Seuls son prix et sa disponibilité suivent.
- Une forme créée par Madal One n'est visible qu'avec un prix et une photo. États : `en_ligne`, `prix_manquant`, `photo_manquante`, `rayon_manquant`, `masquee`, `retiree`, `forme_prise`, `code_inconnu`.
- Personnalisation : la base garde la dernière valeur reçue. Si la valeur du site en diffère, l'administrateur l'a changée et elle n'est plus remplacée.
- `publier_site` régénère le site seulement si le catalogue affiché a changé, une fois par quart d'heure au plus. Un prix ou une disponibilité ne le demandent pas.

**Ordre d'installation : le site d'abord** (base, puis fonction `liaison-madal-one`), Madal One ensuite. Dans l'ordre inverse, les prix ne seraient plus envoyés.

## Origine des commandes (en service depuis le 30/12/2026)

Base : `0010_provenance.sql`. Site : `src/scripts/provenance.ts`. Madal One : `commandes/statistiques.py`.

- `lire_commandes` rend un champ de plus : `provenance`, `facebook`, `site` ou vide (commande d'avant ce suivi).
- `facebook` : le visiteur arrive d'une page facebook.com, ou l'adresse porte `fbclid`. Seul ce mot est gardé, dans l'onglet.
- Une commande passée par le lien personnel compte comme WhatsApp, sauf si le client a écrit « je viens de Facebook » dans les 30 jours (message déjà écrit dans le lien WhatsApp de la page Facebook). Un code promo cité dans ce message rattache la vente à sa campagne dans le module Marketing.
- Ordre d'installation : Madal One, migration, fonction `commander`, puis pages du site.

## Avis des clients livrés (en service depuis le 30/12/2026)

Base : `0011_avis.sql`. Site : fonction `avis`, page `/avis/#a=<jeton>` (`noindex`, absente du sitemap), section de la page Distribution, ligne de la page Commander. Madal One : `commandes/avis.py`.

| Action | Champs | Effet |
| --- | --- | --- |
| `ouvrir_avis` | `numero`, `jeton_hash` | Ouvre la page du client. 409 si la commande n'est pas livrée sur le site |
| `lire_avis` | aucun | `avis` : ceux qui n'ont pas encore été repris |
| `accuser_avis` | `numero` | L'avis est rangé dans Madal One |
| `regler_avis` | `numero`, `statut` (`publie`, `refuse`, `essai`) | Publie, écarte ou exclut ; régénère le site |

- La demande d'avis part de Madal One : à la main (« Demander son avis », jusqu'à 14 jours après la livraison) ou automatiquement, si le réglage est allumé, pour les clients venus par WhatsApp. Un seul avis par commande.
- Le jeton se recalcule dans Madal One et n'y est jamais affiché ni enregistré : l'équipe ne peut pas noter à la place d'un client. Le site n'en garde que l'empreinte.
- Seul le DG publie ou écarte. Sont publics : note, commentaire, commune. Jamais le nom.
- La moyenne s'affiche à partir de 5 avis et compte toutes les notes, même non publiées, sauf les essais.
- Note de 3 ou moins : notification au DG seulement.
- Ordre d'installation : migration, fonctions `avis` et `liaison-madal-one`, Madal One, puis pages du site (leur génération lit la table `avis`).
