# Mise en service : commande directe et suivi WhatsApp

Rédigé le 28/12/2026. **Aucune étape n'a été lancée.** Branches : `commande-directe` (site) et `feat/commande-suivi-whatsapp` (Madal One). L'ordre compte : le lien ne doit pas partir avant que la page existe.

1. **Sauvegarder** la base du site et les données de Madal One.
2. **Base du site** : `npx supabase db push --dry-run` doit lister uniquement `0007_commande_directe.sql`, puis `npx supabase db push`. L'ancienne page continue de fonctionner.
3. **Fonction** : `npx supabase functions deploy commander --use-api`.
4. **Site** : fusionner la branche ; vérifier www.madalgroup.ci/commande/ sur un téléphone.
5. **Madal One** : fusionner et installer, suivi éteint. Le texte de réponse automatique déjà enregistré ne change pas.
6. **Réglages** dans Madal One, carte « Réponse automatique WhatsApp » : remplacer le lien du message par `https://www.madalgroup.ci/commande/`, cocher « Suivre les commandes sur WhatsApp », enregistrer.
7. **Essai réel** depuis un autre téléphone : écrire, ouvrir le lien, commander, confirmer, puis annuler la commande d'essai.

Retour en arrière : décocher le suivi (effet immédiat) et remettre l'ancien lien dans le message. La migration peut rester en place.
