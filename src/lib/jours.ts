// Jours proposés pour recevoir une commande. Du lundi au vendredi, sauf jours fériés : les bureaux
// ouvrent aussi le samedi matin, mais sans commande ce jour-là (src/lib/coordonnees.ts).
// Abidjan est à l'heure UTC toute l'année : tous les calculs sont en UTC, quel que soit le fuseau du téléphone.

/** À partir de 15 h, la commande passe au prochain jour ouvré (choix de MADAL GROUP, 31/12/2026 ; 10 h auparavant). */
export const HEURE_LIMITE_JOUR_MEME = 15;
export const JOURS_MAXIMUM = 60;

// Jours fériés à date fixe. Les fêtes à date variable sont vues à l'appel de confirmation.
const FERIES = ['01-01', '05-01', '08-07', '08-15', '11-01', '11-15', '12-25'];

const JOUR_MS = 86_400_000;
const enIso = (date: Date): string => date.toISOString().slice(0, 10);
const enDate = (iso: string): Date => new Date(`${iso}T00:00:00Z`);

export function ajouterJours(iso: string, nombre: number): string {
  return enIso(new Date(enDate(iso).getTime() + nombre * JOUR_MS));
}

export function estOuvert(iso: string): boolean {
  const jour = enDate(iso).getUTCDay();
  return jour >= 1 && jour <= 5 && !FERIES.includes(iso.slice(5));
}

export interface JourPropose {
  iso: string;
  libelle: string;
  detail: string;
}

const format = (iso: string, options: Intl.DateTimeFormatOptions): string =>
  new Intl.DateTimeFormat('fr-FR', { ...options, timeZone: 'UTC' }).format(enDate(iso));

/** « mardi 29 décembre » */
export const jourLong = (iso: string): string => format(iso, { weekday: 'long', day: 'numeric', month: 'long' });

/** Aujourd'hui si c'est encore possible, puis le prochain jour ouvré. */
export function joursProposes(surCommande: boolean, maintenant = new Date()): JourPropose[] {
  const aujourdhui = enIso(maintenant);
  const proposes: JourPropose[] = [];
  if (!surCommande && estOuvert(aujourdhui) && maintenant.getUTCHours() < HEURE_LIMITE_JOUR_MEME) {
    proposes.push({ iso: aujourdhui, libelle: "Aujourd'hui", detail: '' });
  }
  let prochain = ajouterJours(aujourdhui, 1);
  while (!estOuvert(prochain)) prochain = ajouterJours(prochain, 1);
  const nom = format(prochain, { weekday: 'long' });
  proposes.push({
    iso: prochain,
    libelle: prochain === ajouterJours(aujourdhui, 1) ? 'Demain' : `${nom[0].toUpperCase()}${nom.slice(1)}`,
    detail: '',
  });
  return proposes.map((jour) => ({ ...jour, detail: format(jour.iso, { weekday: 'short', day: 'numeric' }) }));
}

/** Message d'erreur pour un jour choisi au calendrier, ou chaîne vide. */
export function erreurJour(iso: string, surCommande: boolean, maintenant = new Date()): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return 'Choisissez le jour souhaité.';
  const minimum = joursProposes(surCommande, maintenant)[0].iso;
  if (iso < minimum) return 'Ce jour est trop proche. Choisissez-en un autre.';
  if (iso > ajouterJours(enIso(maintenant), JOURS_MAXIMUM)) return 'Choisissez un jour dans les deux prochains mois.';
  if (!estOuvert(iso)) return 'Pas de commande ce jour-là. Choisissez un jour du lundi au vendredi, hors jours fériés.';
  return '';
}
