// Textes des formes de vente et du panier, communs au build et au navigateur.

import type { Enums } from './database.types';
import { formatPrix } from './format';

export const DISPONIBILITE: Record<Enums<'disponibilite_produit'>, string> = {
  disponible: 'Disponible',
  stock_limite: 'Stock limité',
  sur_commande: 'Sur commande',
};

export interface LignePanier {
  produit: string;
  forme: string;
  unite: string;
  quantite: number;
  prix_unitaire_fcfa: number | null;
}

/** « 7 500 FCFA / unité », ou « Prix sur demande ». */
export function prixForme(prix: number | null, unite: string): string {
  return prix === null ? formatPrix(null) : `${formatPrix(prix)} / ${unite}`;
}

/** Prix d'une carte : celui de l'unique forme, sinon le plus bas précédé de « Dès ». */
export function prixCarte(formes: { prix_fcfa: number | null; unite: string }[]): string {
  if (formes.length === 1) return prixForme(formes[0].prix_fcfa, formes[0].unite);
  const connus = formes.filter((forme) => forme.prix_fcfa !== null);
  if (connus.length === 0) return formatPrix(null);
  const moins = connus.reduce((a, b) => ((b.prix_fcfa ?? 0) < (a.prix_fcfa ?? 0) ? b : a));
  return `Dès ${prixForme(moins.prix_fcfa, moins.unite)}`;
}

/** Forme créée d'office pour chaque produit : son nom n'apporte rien au client. */
export const FORME_STANDARD = 'Standard';

/** « Poulets de chair, frais entier (unité) ». */
export function nomLigne(ligne: LignePanier): string {
  const forme = ligne.forme === FORME_STANDARD ? '' : `, ${ligne.forme.toLowerCase()}`;
  return `${ligne.produit}${forme} (${ligne.unite})`;
}

export function totalPanier(lignes: LignePanier[]): string {
  const total = lignes.reduce((somme, ligne) => somme + (ligne.prix_unitaire_fcfa ?? 0) * ligne.quantite, 0);
  const aConfirmer = lignes.some((ligne) => ligne.prix_unitaire_fcfa === null);
  if (total === 0) return 'Prix à confirmer';
  return `${formatPrix(total)}${aConfirmer ? ' + prix à confirmer' : ''}`;
}
