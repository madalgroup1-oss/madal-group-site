/** Logiciels présentés sur l'accueil (dessin « version A » choisi le 31/12/2026).
    La clé est le slug de la fiche dans Supabase ; `ecran` est le rang de la capture affichée (0 = première). */
export interface PresentationLogiciel {
  nom: string;
  metier: string;
  texte: string;
  ecran?: number;
}

export const PRESENTATION_LOGICIELS: Record<string, PresentationLogiciel> = {
  'optigestion-pro': {
    nom: 'OptiGestion Pro',
    metier: "Cabinets et magasins d'optique",
    texte: "Clients, ordonnances, ventes, stock et bons d'assurance.",
  },
  'madal-rh': {
    nom: 'Madal RH',
    metier: 'Paie et ressources humaines',
    texte: 'Bulletins, congés, pointage et déclarations CNPS et ITS.',
    ecran: 1, // tableau de bord
  },
  'madal-flow': {
    nom: 'Madal Flow',
    metier: 'Commerces de gros et de détail',
    texte: 'Commandes, caisse, stock, achats et crédit des clients.',
  },
  projiva: {
    nom: 'PROJIVA',
    metier: "Chantiers de BTP et d'irrigation",
    texte: 'Planning, situations de travaux, budget et réserves.',
  },
  educonnect: {
    nom: 'EduConnect',
    metier: 'Écoles, de la maternelle à la terminale',
    texte: 'Notes, absences, frais et lien avec les parents.',
  },
};
