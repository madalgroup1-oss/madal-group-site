// Mise en forme des textes affichés

/** Espace insécable avant chaque puce « · » ou « • » : une puce ne commence jamais une ligne. */
export function insecablePuces(texte: string): string {
  return texte.replace(/ ([·•]) /g, ' $1 ');
}

/**
 * Prix en FCFA, entier, milliers séparés par une espace insécable : « 25 000 FCFA ».
 * Prix absent : « Prix sur demande ».
 */
export function formatPrix(prix: number | null | undefined): string {
  if (prix === null || prix === undefined) return 'Prix sur demande';
  const milliers = Math.round(prix)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${milliers} FCFA`;
}

/** Date lisible en français, fuseau d'Abidjan : « 17 octobre 2026 ». */
export function formatDate(date: Date): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Abidjan',
  }).format(date);
}

/** Note moyenne : « 4,5 », « 5 ». */
export function formatNote(note: number): string {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(note);
}

const POINT = /^\s*[-•]\s+/;

/** Texte saisi dans /admin : les lignes commençant par un tiret deviennent une liste. */
export function separerPoints(texte: string): { paragraphes: string[]; points: string[] } {
  const lignes = texte.split(/\r?\n/).filter((ligne) => ligne.trim() !== '');
  return {
    paragraphes: lignes.filter((ligne) => !POINT.test(ligne)),
    points: lignes.filter((ligne) => POINT.test(ligne)).map((ligne) => ligne.replace(POINT, '')),
  };
}

export interface GroupeLignes {
  titre: string | null;
  lignes: string[];
}

/**
 * Fonctionnalités saisies ligne par ligne : une ligne sans tiret est le titre des lignes à tiret qui la suivent.
 * Liste sans aucun tiret : un seul groupe, sans titre.
 */
export function grouperLignes(lignes: string[]): GroupeLignes[] {
  if (!lignes.some((ligne) => POINT.test(ligne))) return [{ titre: null, lignes }];
  const groupes: GroupeLignes[] = [];
  lignes.forEach((ligne) => {
    if (!POINT.test(ligne)) groupes.push({ titre: ligne.trim(), lignes: [] });
    else {
      if (groupes.length === 0) groupes.push({ titre: null, lignes: [] });
      groupes[groupes.length - 1]!.lignes.push(ligne.replace(POINT, ''));
    }
  });
  return groupes;
}

/** Prix affiché d'un produit : sa forme la moins chère, ou null s'il n'a aucun prix. « Dès » s'il y a plusieurs formes. */
export function prixProduit(formes: { unite: string; prix_fcfa: number | null }[]): string | null {
  const vendues = formes.filter((forme) => forme.prix_fcfa !== null);
  if (vendues.length === 0) return null;
  const moins = vendues.reduce((a, b) => (b.prix_fcfa! < a.prix_fcfa! ? b : a));
  const unite = /^(unité|pièce|la pièce)$/i.test(moins.unite) ? '' : ` / ${moins.unite}`;
  return `${vendues.length > 1 ? 'Dès ' : ''}${formatPrix(moins.prix_fcfa)}${unite}`;
}

/** Légende d'une capture : « Titre : description » (le premier « : » sépare les deux). */
export function separerLegende(legende: string): { titre: string | null; texte: string | null } {
  const [titre, ...suite] = legende.split(' : ');
  return { titre: titre.trim() || null, texte: suite.join(' : ').trim() || null };
}
