# Mise en service : panier Distribution et liaison Madal One

Rédigé le 28/12/2026. **Aucune étape n'a été lancée.** À suivre dans l'ordre, en trois temps qui peuvent se faire à des jours différents :

| Temps | Résultat | Peut attendre ? |
| --- | --- | --- |
| A. Site | Panier en ligne, commandes suivies dans `/admin` | Non : c'est la base |
| B. Madal One | Nouvelle version en place, liaison éteinte | Oui |
| C. Activation | Prix, stock et commandes circulent seuls | Oui |

**Vous** = accès ou décision de MADAL GROUP. **Claude** = commande que Claude peut lancer sur votre accord.

## Avant de commencer

- [ ] Formes vendues pour chaque produit (vivant, frais, découpé…), unité et prix.
- [ ] Zones et frais de livraison à annoncer aux clients.
- [ ] Personne qui valide les commandes dans Madal One.
- [ ] Facturation GitHub réglée (compte `madalgroup1-oss` → Settings → Billing & plans), pour que les contrôles de Madal One se lancent.
- [ ] Un créneau calme pour le temps B : Madal One est coupé pendant son redémarrage.

---

## A. Mettre le site en ligne

Commandes à lancer sur le PC, dans PowerShell, depuis `C:\madal-group-site`, sur la branche `liaison-madal-one`.

**A1. Sauvegarder la base du site** (Claude). Docker doit être ouvert. Le fichier contient des coordonnées de clients : il reste hors du dépôt et hors des partages.

```powershell
New-Item -ItemType Directory -Force "$HOME\Sauvegardes-site"
```
```powershell
npx supabase db dump --linked --data-only -f "$HOME\Sauvegardes-site\avant-liaison.sql"
```

**A2. Mettre à jour la base** (Claude). Vérifier d'abord ce qui sera appliqué : la liste doit contenir **uniquement** `0006_liaison_madal_one.sql`. Sinon, s'arrêter.

```powershell
npx supabase db push --dry-run
```
```powershell
npx supabase db push
```

Chaque produit reçoit une forme « Standard » avec son prix actuel. L'ancien site continue de fonctionner. **Jusqu'à la fin de A4, ne pas modifier de prix dans `/admin`** : la modification ne serait pas reprise par la nouvelle page.

**A3. Installer la fonction de commande** (Claude).

```powershell
npx supabase functions deploy commander --use-api
```

**A4. Publier la page** (Vous).

1. Cloudflare → Workers & Pages → `madal-group-site` → Deployments : relancer le dernier déploiement en échec de la branche `liaison-madal-one` (**Retry deployment**). Il doit maintenant réussir.
2. Ouvrir l'aperçu proposé et regarder la page Distribution. L'envoi d'une commande y est refusé : c'est normal, seul www.madalgroup.ci est autorisé.
3. Fusionner :

```powershell
gh pr merge 14 --merge --repo madalgroup1-oss/madal-group-site
```

**A5. Vérifier** (Vous), sur téléphone puis sur ordinateur :

- [ ] La page Distribution s'affiche avec les bons prix.
- [ ] Une commande au nom de « TEST MADAL » donne un numéro `WEB-…`.
- [ ] L'email de notification arrive dans la boîte du groupe.
- [ ] La commande apparaît dans `/admin`, onglet **Commandes**. La passer à « Annulée ».

**A6. Saisir les vraies formes** (Vous). `/admin`, onglet **Formes et prix** : renommer « Standard », ajouter les autres formes, leur prix et leur photo. Laisser **Code Madal One** vide pour l'instant.

**En cas de problème :** Cloudflare → Deployments → dernier déploiement correct de `main` → **Rollback to this deployment**. La mise à jour de la base peut rester : elle ne gêne pas l'ancien site.

---

## B. Installer Madal One, liaison éteinte

**B1. Fusionner** (Vous), quand les contrôles GitHub sont verts :

```powershell
gh pr merge 1 --merge --repo madalgroup1-oss/madal-erp
```

**B2. Préparer le serveur** (Claude, avec votre accord). Se connecter :

```powershell
ssh madalrh-vps
```

Puis, sur le serveur, noter la version actuelle (elle sert au retour en arrière) et vérifier qu'aucun fichier n'a été modifié sur place :

```bash
cd /opt/madal-erp && git status --short && git log -1 --oneline
```

La version attendue est `b6926f5`. Si c'en est une autre, ou si des fichiers sont listés, s'arrêter et regarder pourquoi : d'autres nouveautés partiraient en même temps.

**B3. Sauvegarder.** La dernière ligne du journal doit dire `OK`.

```bash
sh /opt/madal-erp/deploy/sauvegarde_vps.sh; tail -n 2 /srv/madal-erp/sauvegardes/sauvegarde.log
```

**B4. Installer.** `umask 022` est indispensable : sans lui, Madal One a déjà redémarré en boucle. Le deuxième fichier garde le module Cartes de visite relié. Seul Madal One redémarre, pas WhatsApp.

```bash
umask 022 && git pull --ff-only
```
```bash
docker compose -f docker-compose.yml -f deploy/cartes/compose.cartes.yml up -d --build --no-deps erp
```

**B5. Vérifier.**

```bash
docker compose -f docker-compose.yml -f deploy/cartes/compose.cartes.yml ps
```

- [ ] `erp` devient `healthy` (compter environ une minute).
- [ ] La connexion, le stock et les BL s'ouvrent normalement sur one.madalgroup.ci.
- [ ] Le menu **Commandes du site** affiche « Liaison avec le site non activée ».
- [ ] Les bonnes personnes voient ce menu. Il est ajouté à chaque démarrage aux profils Gérante, Gérant, Manager et Assistante. Pour le retirer durablement à l'un d'eux, le demander à Claude avant B1 : le décocher dans la gestion des utilisateurs ne tient que jusqu'au redémarrage suivant.

**En cas de problème :** revenir à la version notée en B2. Les données restent compatibles.

```bash
git checkout b6926f5 && docker compose -f docker-compose.yml -f deploy/cartes/compose.cartes.yml up -d --build --no-deps erp
```

Une fois le problème corrigé, `git checkout main` avant de reprendre en B4.

---

## C. Activer la liaison

**C1. Créer le secret partagé et l'enregistrer côté site** (Vous), depuis `C:\madal-group-site`. La commande ne l'affiche pas : elle le place dans le presse-papiers. Ne jamais le coller dans une conversation, un email ou un dépôt.

```powershell
$secret = node -p "require('crypto').randomBytes(32).toString('hex')"; npx supabase secrets set "MADAL_ONE_SECRET=$secret"; Set-Clipboard $secret
```

**C2. Installer la fonction de liaison** (Claude).

```powershell
npx supabase functions deploy liaison-madal-one --use-api
```

Contrôle : sans signature, la fonction doit répondre `401`. Si elle répond `503`, le secret manque.

```powershell
curl.exe -s -o NUL -w "%{http_code}" -X POST -d "{}" https://qiteiwtezuswcojhughs.supabase.co/functions/v1/liaison-madal-one
```

**C3. Vider la file** (Vous). Dans `/admin`, onglet **Commandes** : passer à « Livrée » ou « Annulée » tout ce qui a déjà été traité à la main : ces commandes ne seront pas reprises. Le reste arrivera dans Madal One.

**C4. Donner un code à UN SEUL produit** (Vous), pour l'essai. Le même code des deux côtés, par exemple `POULET-FRAIS` (majuscules, chiffres, tirets) :

1. Site : `/admin`, **Formes et prix**, champ **Code Madal One**.
2. Madal One : fiche produit, champ **Code sur le site internet**. Vérifier le **prix conseillé** (il remplace celui du site), l'**unité** (la même des deux côtés) et le **seuil d'alerte**.

| Stock dans Madal One | Affiché sur le site |
| --- | --- |
| Zéro, ou produit archivé | Sur commande |
| Inférieur ou égal au seuil | Stock limité |
| Au-dessus du seuil | Disponible |

**C5. Allumer** (Vous, pour le secret). Sur le serveur, ouvrir la configuration :

```bash
nano /opt/madal-erp/.env
```

Ajouter ces deux lignes (coller le secret après le signe égal), enregistrer avec Ctrl+O puis Entrée, quitter avec Ctrl+X :

```text
MADAL_SITE_URL=https://qiteiwtezuswcojhughs.supabase.co/functions/v1/liaison-madal-one
MADAL_SITE_SECRET=
```

Relancer Madal One, puis vérifier le message « échanges avec le site toutes les 5 min » :

```bash
cd /opt/madal-erp && docker compose -f docker-compose.yml -f deploy/cartes/compose.cartes.yml up -d --no-deps erp
```
```bash
docker compose -f docker-compose.yml -f deploy/cartes/compose.cartes.yml logs --tail 80 erp | grep SITE
```

Sur le PC, vider ensuite le presse-papiers :

```powershell
Set-Clipboard " "; Remove-Variable secret
```

**C6. Essai complet** (Vous). Dans Madal One, **Commandes du site**, bouton **Actualiser depuis le site** :

- [ ] Aucun message « À vérifier ».
- [ ] Le prix et la disponibilité du produit d'essai sont corrects sur le site.
- [ ] Une commande « TEST MADAL » passée sur le site arrive « À confirmer ».
- [ ] Après confirmation puis actualisation, `/admin` affiche « Confirmée ».
- [ ] L'annuler dans Madal One (motif « Commande d'essai »), puis actualiser : `/admin` affiche « Annulée ».

Ne pas créer de BL ni de facture pour l'essai : ils entreraient dans le stock et la comptabilité réels. Pour confirmer, choisir un client existant plutôt que d'en créer un faux.

**C7. Généraliser** (Vous). Ajouter les codes des autres produits, quelques-uns à la fois, en vérifiant le site après chaque série. Regarder la page **Commandes du site** matin et soir la première semaine.

**Pour éteindre la liaison :** vider la valeur des deux lignes dans `.env`, puis relancer la commande de démarrage de C5. Le site reste ouvert ; les commandes attendent et seront reprises au rallumage. Les prix restent ceux du dernier envoi.

---

## Au quotidien

- Un prix ou un stock se change dans **Madal One** pour les produits qui ont un code, dans **`/admin`** pour les autres.
- Une commande reprise par Madal One avance dans Madal One ; `/admin` ne fait plus que l'afficher.
- Elle passe à « Livrée » quand son bon de livraison est facturé.

## Repères

| Élément | Valeur |
| --- | --- |
| Côté site | https://github.com/madalgroup1-oss/madal-group-site/pull/14 |
| Côté Madal One | https://github.com/madalgroup1-oss/madal-erp/pull/1 |
| Détail technique des échanges | `docs/liaison-madal-one.md` |
| Serveur de Madal One | `/opt/madal-erp`, données dans `/srv/madal-erp/data` |
