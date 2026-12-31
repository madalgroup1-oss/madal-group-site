// Questions fréquentes de la page Distribution (réponses de MADAL GROUP, 31/12/2026).
// Horaires, heure limite, adresse et téléphones viennent des réglages du site : une seule source.
import { ADRESSE, HORAIRES_COMMANDES, TELEPHONES } from '../lib/coordonnees';
import { HEURE_LIMITE_JOUR_MEME } from '../lib/jours';

export interface Question {
  question: string;
  reponse: string;
}

const horaires = `${HORAIRES_COMMANDES[0].toLowerCase()}${HORAIRES_COMMANDES.slice(1)}`;
const limite = `${HEURE_LIMITE_JOUR_MEME} h`;
const telephones = TELEPHONES.map((telephone) => telephone.affiche).join(' ou au ');

export const QUESTIONS_DISTRIBUTION: Question[] = [
  {
    question: 'Comment commander ?',
    reponse:
      'Choisissez vos produits, indiquez vos coordonnées et envoyez. Notre équipe vous appelle pour confirmer.',
  },
  {
    question: 'Quand suis-je livré ?',
    reponse: `${HORAIRES_COMMANDES}, hors jours fériés. Si vous commandez avant ${limite}, la livraison est possible le jour même. Après ${limite}, elle passe au prochain jour ouvré.`,
  },
  {
    question: 'Combien coûte la livraison ?',
    reponse:
      'Elle est à votre charge et dépend de votre commune. Nous vous donnons le prix au téléphone avant de confirmer.',
  },
  {
    question: 'Puis-je venir chercher ma commande ?',
    reponse: `Oui, à ${ADRESSE.split(' – ')[0]}, ${horaires}. Attendez notre appel : nous vous disons quand c'est prêt.`,
  },
  {
    question: 'Que veut dire « Sur commande » ?',
    reponse: "Le produit n'est pas disponible tout de suite. Nous vous confirmons le jour par téléphone.",
  },
  {
    question: 'Comment payer ?',
    reponse: "En espèces ou par mobile money, à la livraison ou au retrait. Rien n'est payé en ligne.",
  },
  {
    question: 'Puis-je annuler ma commande ?',
    reponse: `Oui, appelez-nous au plus vite au ${telephones}.`,
  },
];
