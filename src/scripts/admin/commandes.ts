// Rubrique Commandes de /admin : commandes des pages Distribution et /commande, avancement et note interne.
// Les commandes ne sont jamais créées ni supprimées ici : insertion par l'Edge Function commander.
// Une commande reprise par Madal One (ref_erp) avance dans Madal One : son statut n'est plus modifiable ici.

import { messageErreur, supabase } from './client';
import { annoncer, dateHeure, el, prix } from './dom';
import { formatDate } from '../../lib/format';
import { nomLigne, totalPanier } from '../../lib/formes';
import type { Tables } from '../../lib/database.types';

type Commande = Tables<'commandes'> & { lignes: Tables<'commande_lignes'>[] };
type Statut = Commande['statut'];

const STATUTS: Record<Statut, string> = {
  recue: 'Reçue',
  confirmee: 'Confirmée',
  en_preparation: 'En préparation',
  livree: 'Livrée',
  annulee: 'Annulée',
};

const TON: Record<Statut, 'attention' | 'inactif' | 'actif'> = {
  recue: 'attention',
  confirmee: 'actif',
  en_preparation: 'actif',
  livree: 'inactif',
  annulee: 'inactif',
};

// Filtres conservés pendant la session (retour du détail vers la liste)
const filtres = { statut: '', recherche: '' };

const international = (telephone: string): string => `225${telephone.replace(/\D/g, '').slice(-10)}`;

function correspond(commande: Commande): boolean {
  if (filtres.statut !== '' && commande.statut !== filtres.statut) return false;
  const texte = [commande.numero, commande.nom, commande.telephone, commande.quartier].join(' ').toLowerCase();
  return texte.includes(filtres.recherche.toLowerCase());
}

export async function afficherCommandes(zone: HTMLElement): Promise<void> {
  zone.replaceChildren(el('p', { class: 'admin-chargement' }, 'Chargement…'));
  const { data, error } = await supabase
    .from('commandes')
    .select('*, lignes:commande_lignes(*)')
    .order('cree_le', { ascending: false })
    .limit(1000);
  if (error) {
    zone.replaceChildren(el('p', { class: 'admin-alerte' }, messageErreur(error)));
    return;
  }
  const commandes = (data ?? []) as Commande[];

  const filtreStatut = el(
    'select',
    { 'aria-label': 'Filtrer par statut' },
    el('option', { value: '' }, 'Tous les statuts'),
    ...Object.entries(STATUTS).map(([cle, texte]) =>
      el('option', { value: cle, selected: cle === filtres.statut }, texte),
    ),
  );
  const recherche = el('input', {
    type: 'search',
    class: 'admin-recherche',
    placeholder: 'Rechercher (numéro, nom, téléphone…)',
    'aria-label': 'Rechercher dans les commandes',
    value: filtres.recherche,
  });
  const compte = el('p', { class: 'admin-rubrique__compte', 'aria-live': 'polite' });
  const liste = el('ul', { class: 'admin-liste' });

  const afficherListe = () => {
    const visibles = commandes.filter(correspond);
    const recues = commandes.filter((commande) => commande.statut === 'recue').length;
    compte.textContent = `${visibles.length} commande${visibles.length > 1 ? 's' : ''} affichée${
      visibles.length > 1 ? 's' : ''
    } · ${recues} à confirmer`;
    liste.replaceChildren(
      ...visibles.map((commande) => {
        const ouvrir = el(
          'button',
          { class: 'admin-element', type: 'button' },
          el(
            'span',
            { class: 'admin-element__texte' },
            el('span', { class: 'admin-element__titre' }, `${commande.numero} — ${commande.nom}`),
            el(
              'span',
              { class: 'admin-element__detail' },
              `${dateHeure(commande.cree_le)} · ${totalPanier(commande.lignes)}`,
            ),
            el(
              'span',
              { class: 'admin-element__detail' },
              commande.mode === 'livraison' ? `Livraison : ${commande.quartier}` : 'Retrait sur place',
            ),
          ),
          el('span', { class: `admin-etat admin-etat--${TON[commande.statut]}` }, STATUTS[commande.statut]),
        );
        ouvrir.addEventListener('click', () => afficherDetail(zone, commande));
        return el('li', {}, ouvrir);
      }),
    );
    if (visibles.length === 0) liste.append(el('li', { class: 'admin-vide' }, 'Aucune commande.'));
  };

  filtreStatut.addEventListener('change', () => {
    filtres.statut = filtreStatut.value;
    afficherListe();
  });
  recherche.addEventListener('input', () => {
    filtres.recherche = recherche.value.trim();
    afficherListe();
  });

  zone.replaceChildren(
    el('div', { class: 'admin-rubrique__entete' }, el('div', {}, el('h2', { tabindex: '-1' }, 'Commandes'), compte)),
    el(
      'p',
      { class: 'admin-rubrique__aide' },
      'Commandes passées sur les pages Distribution et Commander. Appelez le client pour confirmer la disponibilité, le prix final et la livraison.',
    ),
    el('div', { class: 'admin-filtres' }, filtreStatut, recherche),
    liste,
  );
  afficherListe();
}

function afficherDetail(zone: HTMLElement, commande: Commande): void {
  const retour = el('button', { class: 'admin-lien', type: 'button' }, '← Retour aux commandes');
  retour.addEventListener('click', () => void afficherCommandes(zone));

  const suivieAilleurs = commande.ref_erp !== null;
  const statut = el(
    'select',
    { id: 'commande-statut', disabled: suivieAilleurs },
    ...Object.entries(STATUTS).map(([cle, texte]) =>
      el('option', { value: cle, selected: cle === commande.statut }, texte),
    ),
  );
  const note = el('textarea', { id: 'commande-note', rows: '4', maxlength: '2000' });
  note.value = commande.note_interne ?? '';
  const alerte = el('p', { class: 'admin-alerte', role: 'alert', hidden: true });

  const enregistrer = el('button', { class: 'bouton', type: 'button' }, 'Enregistrer');
  enregistrer.addEventListener('click', async () => {
    enregistrer.disabled = true;
    alerte.hidden = true;
    const { error } = await supabase
      .from('commandes')
      .update({
        ...(suivieAilleurs ? {} : { statut: statut.value }),
        note_interne: note.value.trim() === '' ? null : note.value.trim(),
      })
      .eq('id', commande.id);
    enregistrer.disabled = false;
    if (error) {
      alerte.textContent = messageErreur(error);
      alerte.hidden = false;
      return;
    }
    annoncer('Commande mise à jour.');
    await afficherCommandes(zone);
  });

  const ligne = (libelle: string, ...contenu: (Node | string)[]) =>
    el('div', { class: 'admin-fiche__ligne' }, el('dt', { class: 'etiquette' }, libelle), el('dd', {}, ...contenu));
  const numero = international(commande.telephone);
  const entete = el('h2', { tabindex: '-1' }, `Commande ${commande.numero}`);

  zone.replaceChildren(
    retour,
    entete,
    el(
      'dl',
      { class: 'admin-fiche' },
      ligne('Reçue le', dateHeure(commande.cree_le)),
      ligne('Client', commande.nom),
      ligne(
        'Téléphone',
        el('a', { href: `tel:+${numero}` }, commande.telephone),
        ' · ',
        el('a', { href: `https://wa.me/${numero}`, target: '_blank', rel: 'noopener' }, 'WhatsApp'),
      ),
      ligne('Remise', commande.mode === 'livraison' ? `Livraison : ${commande.quartier}` : 'Retrait sur place'),
      ligne(
        'Jour souhaité',
        commande.date_souhaitee === null ? 'non précisé' : formatDate(new Date(commande.date_souhaitee)),
      ),
      ligne(
        'Produits',
        el(
          'ul',
          {},
          ...commande.lignes.map((element) =>
            el(
              'li',
              {},
              `${element.quantite} × ${nomLigne(element)} — ${
                element.prix_unitaire_fcfa === null
                  ? 'prix à confirmer'
                  : prix(element.prix_unitaire_fcfa * element.quantite)
              }`,
            ),
          ),
        ),
      ),
      ligne('Total estimé', totalPanier(commande.lignes)),
      ligne('Précisions', el('span', { class: 'admin-fiche__texte' }, commande.commentaire ?? 'aucune')),
      ligne('Madal One', commande.ref_erp ?? 'pas encore reprise'),
    ),
    el(
      'div',
      { class: 'admin-champs' },
      el(
        'div',
        { class: 'champ' },
        el('label', { for: 'commande-statut' }, 'Avancement'),
        statut,
        suivieAilleurs ? el('p', { class: 'champ__aide' }, 'Cette commande est suivie dans Madal One.') : null,
      ),
      el(
        'div',
        { class: 'champ' },
        el('label', { for: 'commande-note' }, 'Note interne'),
        note,
        el('p', { class: 'champ__aide' }, 'Visible uniquement dans l’administration.'),
      ),
    ),
    alerte,
    el('div', { class: 'admin-actions' }, enregistrer),
  );
  entete.focus();
  window.scrollTo({ top: 0 });
}
