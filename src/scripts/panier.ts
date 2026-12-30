// Fiches produits et panier de la page Distribution.
// - Le panier (formes et quantités) est conservé dans le navigateur, sans aucune donnée personnelle.
// - Prix et disponibilités sont relus en direct : la page générée peut dater de la veille.
// - Le total affiché est une estimation ; la base recalcule les prix à l'enregistrement.

import { WHATSAPP } from '../lib/coordonnees';
import type { Enums } from '../lib/database.types';
import { formatPrix } from '../lib/format';
import { DISPONIBILITE, nomLigne, prixCarte, prixForme, totalPanier, type LignePanier } from '../lib/formes';
import { provenance } from './provenance';

const CLE = 'madal-panier';
const QUANTITE_MAX = 999;
const LIGNES_MAX = 50;

const zone = document.querySelector<HTMLElement>('[data-panier]');
const fiches = Array.from(document.querySelectorAll<HTMLDialogElement>('[data-fiche]'));
const choix = new Map<string, HTMLInputElement>();
fiches.forEach((fiche) => {
  fiche.querySelectorAll<HTMLInputElement>('input[data-forme]').forEach((saisie) => choix.set(saisie.value, saisie));
});

const prixDe = (saisie: HTMLInputElement): number | null =>
  saisie.dataset.prix === '' || saisie.dataset.prix === undefined ? null : Number(saisie.dataset.prix);

// ---------- Panier conservé dans le navigateur ----------
function lirePanier(): Map<string, number> {
  try {
    const lues: unknown = JSON.parse(localStorage.getItem(CLE) ?? '[]');
    if (!Array.isArray(lues)) return new Map();
    return new Map(
      lues.filter(
        (ligne): ligne is [string, number] =>
          Array.isArray(ligne) &&
          choix.has(ligne[0]) &&
          Number.isInteger(ligne[1]) &&
          ligne[1] >= 1 &&
          ligne[1] <= QUANTITE_MAX,
      ),
    );
  } catch {
    return new Map();
  }
}

const panier = lirePanier();

function lignes(): LignePanier[] {
  return Array.from(panier, ([id, quantite]) => {
    const saisie = choix.get(id)!;
    return {
      produit: saisie.closest<HTMLElement>('[data-fiche]')?.dataset.produit ?? '',
      forme: saisie.dataset.forme ?? '',
      unite: saisie.dataset.unite ?? '',
      quantite,
      prix_unitaire_fcfa: prixDe(saisie),
    };
  });
}

function lienCommande(commande: LignePanier[], total: string, numero?: string, details: string[] = []): string {
  const message = [
    `Bonjour MADAL GROUP, ${numero ? `voici ma commande ${numero}` : 'je souhaite commander'} :`,
    ...commande.map((ligne) => `- ${ligne.quantite} x ${nomLigne(ligne)}`),
    `Total estimé : ${total}`,
    ...details,
  ].join('\n');
  return `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(message)}`;
}

// ---------- Panier : affichage ----------
function initialiserPanier(racine: HTMLElement): void {
  const trouver = <T extends HTMLElement>(selecteur: string): T => {
    const element = racine.querySelector<T>(selecteur);
    if (!element) throw new Error(`Panier : ${selecteur} absent`);
    return element;
  };
  const barre = trouver('[data-barre]');
  const fenetre = trouver<HTMLDialogElement>('[data-panier-fenetre]');
  const saisie = trouver('[data-panier-saisie]');
  const confirmation = trouver('[data-panier-confirmation]');
  const listeLignes = trouver<HTMLUListElement>('[data-panier-lignes]');
  const formulaire = trouver<HTMLFormElement>('[data-panier-formulaire]');
  const champQuartier = trouver('[data-champ-quartier]');
  const alerte = trouver('[data-panier-alerte]');
  const secours = trouver<HTMLAnchorElement>('[data-secours]');
  const envoyer = trouver<HTMLButtonElement>('[data-envoyer]');
  let enCours = false;

  const annoncer = (texte: string): void => {
    trouver('[data-panier-annonce]').textContent = texte;
  };

  function actualiser(): void {
    try {
      localStorage.setItem(CLE, JSON.stringify(Array.from(panier)));
    } catch {
      // Navigation privée ou stockage plein : le panier reste valable jusqu'à la fermeture de la page
    }
    const contenu = lignes();
    const vide = contenu.length === 0;
    barre.hidden = vide;
    document.documentElement.classList.toggle('panier-actif', !vide);
    trouver('[data-barre-total]').textContent = totalPanier(contenu);
    trouver('[data-barre-compte]').textContent = `${contenu.length} produit${contenu.length > 1 ? 's' : ''} choisi${contenu.length > 1 ? 's' : ''}`;
    trouver('[data-panier-total]').textContent = totalPanier(contenu);
    listeLignes.replaceChildren(
      ...Array.from(panier.keys()).map((id, index) => elementLigne(id, contenu[index])),
    );
  }

  function bouton(classe: string, texte: string, libelle: string, action: () => void): HTMLButtonElement {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = classe;
    element.textContent = texte;
    element.setAttribute('aria-label', libelle);
    element.addEventListener('click', action);
    return element;
  }

  function elementLigne(id: string, ligne: LignePanier): HTMLLIElement {
    const nom = nomLigne(ligne);
    // La liste est reconstruite : le focus revient sur le bouton utilisé
    const changer = (ecart: number) => {
      panier.set(id, Math.min(QUANTITE_MAX, Math.max(1, ligne.quantite + ecart)));
      const rang = Array.from(panier.keys()).indexOf(id);
      actualiser();
      listeLignes.children[rang]?.querySelectorAll<HTMLButtonElement>('.quantite__bouton')[ecart > 0 ? 1 : 0]?.focus();
      annoncer(`${nom} : ${panier.get(id)}`);
    };
    const element = document.createElement('li');
    element.className = 'panier__ligne';
    const texte = document.createElement('p');
    const titre = document.createElement('strong');
    titre.textContent = nom;
    const prix = document.createElement('span');
    prix.textContent =
      ligne.prix_unitaire_fcfa === null ? 'Prix à confirmer' : formatPrix(ligne.prix_unitaire_fcfa * ligne.quantite);
    texte.append(titre, prix);
    const quantite = document.createElement('div');
    quantite.className = 'quantite';
    const valeur = document.createElement('span');
    valeur.className = 'quantite__valeur';
    valeur.textContent = String(ligne.quantite);
    quantite.append(
      bouton('quantite__bouton', '−', `Diminuer la quantité : ${nom}`, () => changer(-1)),
      valeur,
      bouton('quantite__bouton', '+', `Augmenter la quantité : ${nom}`, () => changer(1)),
      bouton('panier__retirer', 'Retirer', `Retirer ${nom}`, () => {
        panier.delete(id);
        actualiser();
        annoncer(`${nom} retiré de la commande.`);
        if (panier.size === 0) fenetre.close();
        else trouver('#panier-titre').focus();
      }),
    );
    element.append(texte, quantite);
    return element;
  }

  // ---------- Coordonnées ----------
  const valeur = (nom: string): string => String(new FormData(formulaire).get(nom) ?? '').trim();
  const longueur = (texte: string): number => Array.from(texte).length;

  function verifier(nom: string): string {
    const texte = valeur(nom);
    if (nom === 'nom' && (longueur(texte) < 2 || longueur(texte) > 100)) return 'Indiquez votre nom (2 à 100 caractères).';
    if (nom === 'telephone' && !/^(\+225|00225)?\d{10}$/.test(texte.replace(/[\s.\-()]/g, ''))) {
      return 'Indiquez un numéro ivoirien à 10 chiffres (ex. 07 87 45 76 18).';
    }
    if (nom === 'quartier' && valeur('mode') === 'livraison' && longueur(texte) < 2) {
      return 'Indiquez votre commune et votre quartier.';
    }
    if (nom === 'consentement' && texte === '') return 'Votre accord est nécessaire pour traiter la commande.';
    return '';
  }

  function montrerErreur(nom: string, message: string): void {
    const zoneErreur = formulaire.querySelector<HTMLElement>(`[data-erreur="${nom}"]`);
    if (zoneErreur) zoneErreur.textContent = message;
    const champ = formulaire.querySelector<HTMLInputElement>(`[name="${nom}"]`);
    if (message === '') champ?.removeAttribute('aria-invalid');
    else champ?.setAttribute('aria-invalid', 'true');
  }

  function montrerAlerte(message: string): void {
    trouver('[data-panier-alerte-texte]').textContent = message;
    alerte.hidden = message === '';
    if (message === '') return;
    const contenu = lignes();
    secours.href = lienCommande(contenu, totalPanier(contenu), undefined, [
      `Nom : ${valeur('nom')}`,
      `Téléphone : ${valeur('telephone')}`,
      valeur('mode') === 'livraison' ? `Livraison : ${valeur('quartier')}` : 'Retrait sur place',
      ...(valeur('commentaire') === '' ? [] : [`Précisions : ${valeur('commentaire')}`]),
    ]);
  }

  const CHAMPS = ['nom', 'telephone', 'quartier', 'consentement'];
  formulaire.addEventListener('input', (evenement) => {
    const champ = evenement.target as HTMLInputElement;
    if (champ.name === 'mode') {
      champQuartier.hidden = champ.value !== 'livraison';
      montrerErreur('quartier', '');
    } else if (champ.getAttribute('aria-invalid') === 'true') {
      montrerErreur(champ.name, verifier(champ.name));
    }
  });

  formulaire.addEventListener('submit', async (evenement) => {
    evenement.preventDefault();
    if (enCours || panier.size === 0) return;
    montrerAlerte('');
    CHAMPS.forEach((nom) => montrerErreur(nom, verifier(nom)));
    const invalide = formulaire.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (invalide) {
      invalide.focus();
      return;
    }

    enCours = true;
    envoyer.setAttribute('aria-disabled', 'true');
    envoyer.textContent = 'Envoi en cours…';
    try {
      const reponse = await fetch(racine.dataset.urlCommande ?? '', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nom: valeur('nom'),
          telephone: valeur('telephone'),
          mode: valeur('mode'),
          quartier: valeur('quartier'),
          commentaire: valeur('commentaire'),
          consentement: valeur('consentement') !== '',
          site_web: valeur('site_web'),
          provenance,
          lignes: Array.from(panier, ([forme_id, quantite]) => ({ forme_id, quantite })),
        }),
      });
      const resultat = (await reponse.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        erreurs?: Record<string, string>;
        commande?: { numero: string; lignes: LignePanier[] };
      };
      if (!reponse.ok || resultat.ok !== true || !resultat.commande) {
        Object.entries(resultat.erreurs ?? {}).forEach(([nom, message]) => montrerErreur(nom, message));
        montrerAlerte(resultat.message ?? "L'envoi a échoué. Vous pouvez passer votre commande sur WhatsApp.");
        if (reponse.status === 409) await relirePrix().catch(() => undefined);
        return;
      }
      // Lignes et prix renvoyés par la base : ce sont eux qui font foi
      const { numero, lignes: enregistrees } = resultat.commande;
      const total = totalPanier(enregistrees);
      trouver('[data-confirmation-numero]').textContent = numero;
      trouver('[data-confirmation-total]').textContent = total;
      trouver<HTMLAnchorElement>('[data-confirmation-whatsapp]').href = lienCommande(enregistrees, total, numero);
      panier.clear();
      actualiser();
      formulaire.reset();
      champQuartier.hidden = false;
      saisie.hidden = true;
      confirmation.hidden = false;
      fenetre.scrollTop = 0;
      trouver('[data-confirmation-titre]').focus();
    } catch {
      montrerAlerte('Connexion impossible. Réessayez, ou envoyez votre commande sur WhatsApp.');
    } finally {
      enCours = false;
      envoyer.removeAttribute('aria-disabled');
      envoyer.textContent = 'Envoyer ma commande';
    }
  });

  trouver('[data-ouvre-panier]').addEventListener('click', () => {
    saisie.hidden = false;
    confirmation.hidden = true;
    montrerAlerte('');
    fenetre.showModal();
  });

  // ---------- Fiches ----------
  fiches.forEach((fiche) => {
    const sortie = fiche.querySelector<HTMLElement>('[data-quantite]')!;
    let quantite = 1;
    const active = (): HTMLInputElement => fiche.querySelector<HTMLInputElement>('input[data-forme]:checked')!;

    const montrer = (): void => {
      const forme = active();
      fiche.querySelectorAll<HTMLElement>('[data-visuel]').forEach((visuel) => {
        visuel.hidden = visuel.dataset.visuel !== forme.value;
      });
      fiche.querySelector('[data-fiche-prix]')!.textContent = prixForme(prixDe(forme), forme.dataset.unite ?? '');
      fiche.querySelector('[data-fiche-unite]')!.textContent = forme.dataset.unite ?? '';
      fiche.querySelector('[data-fiche-disponibilite]')!.textContent =
        DISPONIBILITE[forme.dataset.disponibilite as Enums<'disponibilite_produit'>];
      sortie.textContent = String(quantite);
    };
    const changer = (ecart: number): void => {
      quantite = Math.min(QUANTITE_MAX, Math.max(1, quantite + ecart));
      sortie.textContent = String(quantite);
    };

    fiche.addEventListener('change', montrer);
    fiche.querySelector('[data-moins]')?.addEventListener('click', () => changer(-1));
    fiche.querySelector('[data-plus]')?.addEventListener('click', () => changer(1));
    fiche.querySelector('[data-ajouter]')?.addEventListener('click', () => {
      const id = active().value;
      if (!panier.has(id) && panier.size >= LIGNES_MAX) {
        annoncer('Votre commande contient déjà 50 produits.');
        fiche.close();
        return;
      }
      panier.set(id, Math.min(QUANTITE_MAX, (panier.get(id) ?? 0) + quantite));
      actualiser();
      fiche.close();
      annoncer(`${fiche.dataset.produit} ajouté à votre commande.`);
    });
    document.querySelectorAll(`[data-ouvre-fiche="${fiche.dataset.fiche}"]`).forEach((declencheur) =>
      declencheur.addEventListener('click', () => {
        quantite = 1;
        montrer();
        fiche.showModal();
      }),
    );
  });

  // Fermeture : croix ou clic à l'extérieur (la touche Échap est gérée par le navigateur)
  [fenetre, ...fiches].forEach((dialogue) =>
    dialogue.addEventListener('click', (evenement) => {
      const cible = evenement.target as Element;
      if (cible === dialogue || cible.closest('[data-fermer]')) dialogue.close();
    }),
  );

  // ---------- Prix et disponibilités en direct ----------
  async function relirePrix(): Promise<void> {
    const url = import.meta.env.PUBLIC_SUPABASE_URL;
    const reponse = await fetch(`${url}/rest/v1/produit_formes?select=id,prix_fcfa,disponibilite`, {
      headers: { apikey: import.meta.env.PUBLIC_SUPABASE_ANON_KEY ?? '' },
    });
    if (!reponse.ok) return;
    const formes = (await reponse.json()) as Pick<
      { id: string; prix_fcfa: number | null; disponibilite: Enums<'disponibilite_produit'> },
      'id' | 'prix_fcfa' | 'disponibilite'
    >[];
    formes.forEach((forme) => {
      const element = choix.get(forme.id);
      if (!element) return;
      element.dataset.prix = forme.prix_fcfa === null ? '' : String(forme.prix_fcfa);
      element.dataset.disponibilite = forme.disponibilite;
      const libelle = document.querySelector(`[data-prix-forme="${forme.id}"]`);
      if (libelle) libelle.textContent = formatPrix(forme.prix_fcfa);
    });
    // Formes masquées depuis la dernière publication : plus proposées, et retirées du panier
    const enVente = new Set(formes.map((forme) => forme.id));
    const retirees: string[] = [];
    choix.forEach((element, id) => {
      element.disabled = !enVente.has(id);
      if (!element.disabled) return;
      element.checked = false;
      if (panier.delete(id)) retirees.push(element.closest<HTMLElement>('[data-fiche]')?.dataset.produit ?? '');
    });
    fiches.forEach((fiche) => {
      const proposees = Array.from(fiche.querySelectorAll<HTMLInputElement>('input[data-forme]:enabled'));
      document.querySelectorAll<HTMLButtonElement>(`[data-ouvre-fiche="${fiche.dataset.fiche}"]`).forEach((bouton) => {
        bouton.disabled = proposees.length === 0;
      });
      if (proposees.length === 0) {
        fiche.close();
        const carte = document.querySelector(`[data-prix-carte="${fiche.dataset.fiche}"]`);
        if (carte) carte.textContent = 'Indisponible';
        return;
      }
      if (!proposees.some((element) => element.checked)) proposees[0].checked = true;
      const carte = document.querySelector(`[data-prix-carte="${fiche.dataset.fiche}"]`);
      if (carte) {
        carte.textContent = prixCarte(
          proposees.map((element) => ({ prix_fcfa: prixDe(element), unite: element.dataset.unite ?? '' })),
        );
      }
      if (fiche.open) fiche.dispatchEvent(new Event('change'));
    });
    actualiser();
    if (retirees.length > 0) {
      const message = `Plus proposé, retiré de votre commande : ${retirees.join(', ')}.`;
      annoncer(message);
      if (fenetre.open) montrerAlerte(message);
      if (panier.size === 0) fenetre.close();
    }
  }

  actualiser();
  relirePrix().catch(() => {
    // Hors connexion : les prix de la dernière publication restent affichés
  });
}

if (zone) initialiserPanier(zone);
