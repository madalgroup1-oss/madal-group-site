// Page /commande : choix des produits, coordonnées, envoi.
// - Le panier est partagé avec la page Distribution (même mémoire du navigateur, sans donnée personnelle).
// - Prix et disponibilités sont relus en direct ; la base recalcule les prix à l'enregistrement.
// - Lien personnel (#c=…) : retiré de la barre d'adresse dès l'ouverture, pour que partager la page ne
//   partage pas le lien. Le serveur ne renvoie que des coordonnées masquées.

import { lienWhatsApp } from '../lib/coordonnees';
import type { Enums } from '../lib/database.types';
import { formatPrix } from '../lib/format';
import { DISPONIBILITE, FORME_STANDARD, totalPanier, type LignePanier } from '../lib/formes';
import { ajouterJours, erreurJour, jourLong, joursProposes, JOURS_MAXIMUM } from '../lib/jours';
import { provenance } from './provenance';

type Disponibilite = Enums<'disponibilite_produit'>;
interface Forme {
  id: string;
  nom: string;
  unite: string;
  prix_fcfa: number | null;
  disponibilite: Disponibilite;
  enVente: boolean;
  carte: HTMLElement;
}
interface ClientConnu {
  prenom: string;
  telephone: string;
  commune: string | null;
  mode: 'livraison' | 'retrait';
  lignes: { forme_id: string; quantite: number }[];
}
interface Reponse {
  ok?: boolean;
  message?: string;
  erreurs?: Record<string, string>;
  client?: ClientConnu | null;
  commande?: { numero: string; lignes: LignePanier[] };
}

const CLE_PANIER = 'madal-panier';
const CLE_JETON = 'madal-lien';
const JETON = /^[A-Za-z0-9_-]{22}$/;
const QUANTITE_MAX = 999;
const LIGNES_MAX = 50;
const DELAI_ENVOI_MS = 30_000;

const zone = document.querySelector<HTMLElement>('[data-commande]');
if (zone) demarrer(zone);

function demarrer(racine: HTMLElement): void {
  const trouver = <T extends HTMLElement = HTMLElement>(selecteur: string): T => {
    const element = racine.querySelector<T>(selecteur);
    if (!element) throw new Error(`Commande : ${selecteur} absent`);
    return element;
  };
  const feuille = trouver<HTMLDialogElement>('[data-feuille]');
  const fenetreFormes = trouver<HTMLDialogElement>('[data-formes-fenetre]');
  const formulaire = trouver<HTMLFormElement>('[data-etape="coordonnees"]');
  const envoyer = trouver<HTMLButtonElement>('[data-envoyer]');
  const champDate = trouver<HTMLInputElement>('[name="date"]');
  const cartes = Array.from(racine.querySelectorAll<HTMLElement>('[data-produit]'));

  const formes = new Map<string, Forme>();
  cartes.forEach((carte) => {
    (JSON.parse(carte.dataset.formes ?? '[]') as Omit<Forme, 'enVente' | 'carte'>[]).forEach((forme) =>
      formes.set(forme.id, { ...forme, enVente: true, carte }),
    );
  });
  const formesDe = (carte: HTMLElement): Forme[] =>
    Array.from(formes.values()).filter((forme) => forme.carte === carte && forme.enVente && forme.prix_fcfa !== null);

  // Produit touché sur l'accueil (/commande/#produit=…) : lu avant que l'adresse soit nettoyée
  const demande = new URLSearchParams(location.hash.slice(1)).get('produit');
  let jeton = lireJeton();
  let connu: ClientConnu | null = null;
  let tourReconnaissance = 0; // une réponse tardive ne doit pas ramener un client qui vient d'être oublié
  let jour = '';
  let autreJour = false;
  let enCours = false;
  let envoi = { contenu: '', cle: '' };

  // ---------- Mémoire du navigateur ----------
  function lireJeton(): string {
    const recu = new URLSearchParams(location.hash.slice(1)).get('c') ?? '';
    if (location.hash !== '') history.replaceState(null, '', location.pathname);
    try {
      if (JETON.test(recu)) sessionStorage.setItem(CLE_JETON, recu);
      const garde = sessionStorage.getItem(CLE_JETON) ?? '';
      return JETON.test(garde) ? garde : '';
    } catch {
      return JETON.test(recu) ? recu : '';
    }
  }

  function lirePanier(): Map<string, number> {
    try {
      const lues: unknown = JSON.parse(localStorage.getItem(CLE_PANIER) ?? '[]');
      if (!Array.isArray(lues)) return new Map();
      return new Map(
        lues.filter(
          (ligne): ligne is [string, number] =>
            Array.isArray(ligne) &&
            formes.has(ligne[0]) &&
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

  // ---------- Textes ----------
  const annoncer = (texte: string): void => {
    trouver('[data-annonce]').textContent = texte;
  };
  const nomForme = (forme: Forme): string => {
    const produit = forme.carte.dataset.produit ?? '';
    return forme.nom === FORME_STANDARD ? produit : `${produit}, ${forme.nom.toLowerCase()}`;
  };
  // « unité » et « pièce » vont de soi ; « kg » ou « carton » doivent se voir
  const parUnite = (unite: string): string => (/^(unité|pièce|la pièce)$/i.test(unite) ? '' : ` / ${unite}`);
  const surCommande = (): Forme[] =>
    Array.from(panier.keys(), (id) => formes.get(id)!).filter((forme) => forme.disponibilite === 'sur_commande');

  function lignes(): LignePanier[] {
    return Array.from(panier, ([id, quantite]) => {
      const forme = formes.get(id)!;
      return {
        produit: forme.carte.dataset.produit ?? '',
        forme: forme.nom,
        unite: forme.unite,
        quantite,
        prix_unitaire_fcfa: forme.prix_fcfa,
      };
    });
  }

  function photos(cible: HTMLElement, choisies: Forme[]): void {
    const vues = new Set(choisies.map((forme) => forme.carte));
    cible.replaceChildren(
      ...Array.from(vues)
        .slice(0, 3)
        .flatMap((carte) => vignette(carte) ?? []),
    );
  }

  function vignette(carte: HTMLElement): HTMLImageElement | null {
    const source = carte.querySelector('img');
    if (!source) return null;
    const image = document.createElement('img');
    image.src = source.currentSrc || source.src;
    image.alt = '';
    return image;
  }

  function creer<K extends keyof HTMLElementTagNameMap>(balise: K, classe: string, texte = ''): HTMLElementTagNameMap[K] {
    const element = document.createElement(balise);
    element.className = classe;
    element.textContent = texte;
    if (element instanceof HTMLButtonElement) element.type = 'button';
    return element;
  }

  const disponibilite = (forme: Forme): HTMLElement => {
    const element = creer('span', 'disponibilite', DISPONIBILITE[forme.disponibilite]);
    element.dataset.etat = forme.disponibilite;
    return element;
  };

  // ---------- Affichage ----------
  function actualiser(): void {
    try {
      localStorage.setItem(CLE_PANIER, JSON.stringify(Array.from(panier)));
    } catch {
      // Navigation privée ou stockage plein : le panier reste valable jusqu'à la fermeture de la page
    }
    let proposes = 0;
    cartes.forEach((carte) => {
      const vendues = formesDe(carte);
      carte.hidden = vendues.length === 0;
      if (carte.hidden) return;
      proposes += 1;
      const moins = vendues.reduce((a, b) => (b.prix_fcfa! < a.prix_fcfa! ? b : a));
      carte.querySelector('[data-prix]')!.textContent =
        `${vendues.length > 1 ? 'Dès ' : ''}${formatPrix(moins.prix_fcfa)}${parUnite(moins.unite)}`;
      const etat = carte.querySelector<HTMLElement>('[data-disponibilite]')!;
      etat.textContent = vendues.length > 1 ? `${vendues.length} choix` : DISPONIBILITE[vendues[0].disponibilite];
      etat.dataset.etat = vendues.length > 1 ? 'choix' : vendues[0].disponibilite;
      const quantite = Array.from(panier).reduce((n, [id, q]) => n + (formes.get(id)!.carte === carte ? q : 0), 0);
      carte.classList.toggle('produit--choisi', quantite > 0);
      const compteur = carte.querySelector<HTMLElement>('[data-quantite]')!;
      compteur.hidden = quantite === 0;
      compteur.textContent = String(quantite);
      const retirer = carte.querySelector<HTMLElement>('[data-retirer]')!;
      retirer.hidden = quantite === 0;
      retirer.setAttribute('aria-label', `Retirer ${carte.dataset.produit} (${quantite} dans la commande)`);
      carte.querySelector('.produit__bouton[data-ajouter]')!.setAttribute(
        'aria-label',
        `Ajouter ${carte.dataset.produit}${quantite === 0 ? '' : ` (${quantite} dans la commande)`}`,
      );
    });
    trouver('[data-vide]').hidden = proposes > 0;
    trouver('[data-barre]').hidden = panier.size === 0;
    photos(trouver('[data-barre-photos]'), Array.from(panier.keys(), (id) => formes.get(id)!));
    racine.querySelectorAll('[data-total]').forEach((element) => {
      element.textContent = totalPanier(lignes());
    });
    trouver('[data-lignes]').replaceChildren(...Array.from(panier, ([id, quantite]) => elementLigne(formes.get(id)!, quantite)));
    envoyer.textContent = `Envoyer · ${totalPanier(lignes())}`;
    montrerReprise();
  }

  function ajouter(forme: Forme): void {
    if (!panier.has(forme.id) && panier.size >= LIGNES_MAX) {
      annoncer('Votre commande contient déjà 50 produits.');
      return;
    }
    panier.set(forme.id, Math.min(QUANTITE_MAX, (panier.get(forme.id) ?? 0) + 1));
    actualiser();
    annoncer(`${nomForme(forme)} : ${panier.get(forme.id)}`);
  }

  function retirer(forme: Forme): void {
    const suivante = (panier.get(forme.id) ?? 0) - 1;
    if (suivante < 1) panier.delete(forme.id);
    else panier.set(forme.id, suivante);
    actualiser();
    annoncer(suivante < 1 ? `${nomForme(forme)} retiré de la commande.` : `${nomForme(forme)} : ${suivante}`);
  }

  function elementLigne(forme: Forme, quantite: number): HTMLLIElement {
    const nom = nomForme(forme);
    const element = creer('li', 'ligne');
    const image = vignette(forme.carte);
    const texte = creer('div', 'ligne__texte');
    texte.append(creer('strong', '', nom), creer('span', '', `${formatPrix(forme.prix_fcfa)}${parUnite(forme.unite)}`));
    if (forme.disponibilite === 'sur_commande') texte.append(disponibilite(forme));
    const reglage = creer('div', 'ligne__quantite');
    const bouton = (signe: string, libelle: string, ecart: number): HTMLButtonElement => {
      const action = creer('button', '', signe);
      action.setAttribute('aria-label', `${libelle} : ${nom}`);
      action.addEventListener('click', () => {
        const suivante = Math.min(QUANTITE_MAX, quantite + ecart);
        const rang = Array.from(panier.keys()).indexOf(forme.id);
        if (suivante < 1) panier.delete(forme.id);
        else panier.set(forme.id, suivante);
        actualiser();
        annoncer(suivante < 1 ? `${nom} retiré de la commande.` : `${nom} : ${suivante}`);
        if (panier.size === 0) feuille.close();
        // La liste est reconstruite : le focus revient sur le bouton utilisé
        else if (suivante < 1) trouver('[data-feuille-titre]').focus();
        else trouver('[data-lignes]').children[rang]?.querySelectorAll('button')[ecart > 0 ? 1 : 0]?.focus();
      });
      return action;
    };
    reglage.append(bouton('−', 'Diminuer', -1), creer('span', '', String(quantite)), bouton('+', 'Augmenter', 1));
    element.append(...(image ? [image] : []), texte, reglage);
    return element;
  }

  function ajouterProduit(carte: HTMLElement): void {
    const vendues = formesDe(carte);
    if (vendues.length === 1) ajouter(vendues[0]);
    else if (vendues.length > 1) choisirForme(carte, vendues);
  }

  cartes.forEach((carte) =>
    carte
      .querySelectorAll('[data-ajouter]')
      .forEach((bouton) => bouton.addEventListener('click', () => ajouterProduit(carte))),
  );

  cartes.forEach((carte) =>
    carte.querySelector('[data-retirer]')!.addEventListener('click', () => {
      const choisies = Array.from(panier.keys(), (id) => formes.get(id)!).filter((forme) => forme.carte === carte);
      // Plusieurs formes du même produit : le client choisit laquelle diminuer dans sa commande
      if (choisies.length > 1) ouvrir('panier');
      else if (choisies.length === 1) {
        retirer(choisies[0]);
        // Le bouton « − » disparaît à zéro : le focus passe au bouton « + »
        if (!panier.has(choisies[0].id)) carte.querySelector<HTMLElement>('.produit__bouton[data-ajouter]')!.focus();
      }
    }),
  );

  function choisirForme(carte: HTMLElement, vendues: Forme[]): void {
    trouver('[data-formes-titre]').textContent = carte.dataset.produit ?? '';
    trouver('[data-formes-liste]').replaceChildren(
      ...vendues.map((forme) => {
        const bouton = creer('button', 'choix-forme');
        const nom = creer('span', '', forme.nom);
        nom.append(disponibilite(forme));
        bouton.append(nom, creer('strong', '', `${formatPrix(forme.prix_fcfa)}${parUnite(forme.unite)}`));
        bouton.addEventListener('click', () => {
          fenetreFormes.close();
          ajouter(forme);
        });
        return bouton;
      }),
    );
    fenetreFormes.showModal();
  }

  // ---------- Client reconnu ----------
  const lignesReprises = (): [Forme, number][] =>
    (connu?.lignes ?? []).flatMap(({ forme_id, quantite }) => {
      const forme = formes.get(forme_id);
      return forme && forme.enVente && forme.prix_fcfa !== null ? [[forme, quantite] as [Forme, number]] : [];
    });

  function montrerReprise(): void {
    const reprises = lignesReprises();
    trouver('[data-titre]').textContent = connu ? `Bonjour ${connu.prenom}` : 'Que désirez-vous ?';
    trouver('[data-autre]').hidden = connu === null;
    trouver('[data-reprise]').hidden = reprises.length === 0;
    photos(trouver('[data-reprise-photos]'), reprises.map(([forme]) => forme));
    trouver('[data-reprise-lignes]').textContent = reprises
      .map(([forme, quantite]) => `${quantite} × ${nomForme(forme)}`)
      .join(' + ');
  }

  async function reconnaitre(): Promise<void> {
    if (jeton === '') return;
    const tour = ++tourReconnaissance;
    const reponse = await appeler({ action: 'reconnaitre', jeton });
    if (tour !== tourReconnaissance) return;
    connu = reponse.resultat.client ?? null;
    if (connu && !feuille.open) {
      trouver<HTMLInputElement>(`[name="mode"][value="${connu.mode === 'retrait' ? 'retrait' : 'livraison'}"]`).checked = true;
    }
    montrerReprise();
    if (feuille.open) montrerCoordonnees();
  }

  function oublier(): void {
    jeton = '';
    tourReconnaissance += 1;
    connu = null;
    try {
      sessionStorage.removeItem(CLE_JETON);
    } catch {
      // Stockage indisponible : le lien n'y était pas
    }
    montrerReprise();
    trouver('[data-titre]').scrollIntoView({ block: 'start' });
  }

  trouver('[data-oublier]').addEventListener('click', oublier);
  trouver('[data-reprendre]').addEventListener('click', () => {
    panier.clear();
    lignesReprises().forEach(([forme, quantite]) => panier.set(forme.id, quantite));
    actualiser();
    ouvrir('panier');
  });
  trouver('[data-corriger]').addEventListener('click', () => {
    tourReconnaissance += 1;
    connu = null; // les coordonnées sont ressaisies, le lien avec la conversation est gardé
    montrerReprise();
    montrerCoordonnees();
    trouver('[name="nom"]').focus();
  });

  // ---------- Feuille : quantités, puis coordonnées ----------
  const valeur = (nom: string): string => String(new FormData(formulaire).get(nom) ?? '').trim();

  function ouvrir(etape: 'panier' | 'coordonnees'): void {
    feuille.querySelectorAll<HTMLElement>('[data-etape]').forEach((element) => {
      element.hidden = element.dataset.etape !== etape;
    });
    if (etape === 'panier') trouver('[data-feuille-titre]').textContent = 'Votre commande';
    else {
      montrerAlerte('');
      montrerCoordonnees();
      montrerJours();
    }
    if (!feuille.open) feuille.showModal();
    feuille.scrollTop = 0;
    trouver('[data-feuille-titre]').focus();
  }

  function montrerCoordonnees(): void {
    const livraison = valeur('mode') === 'livraison';
    if (!formulaire.hidden) trouver('[data-feuille-titre]').textContent = livraison ? 'Où livrer ?' : 'Où venir ?';
    trouver('[data-livraison]').hidden = !livraison;
    trouver('[data-retrait]').hidden = livraison;
    trouver('[data-connu]').hidden = connu === null;
    if (connu) {
      trouver('[data-connu-nom]').textContent =
        livraison && connu.commune ? `${connu.prenom}, à ${connu.commune}` : connu.prenom;
      trouver('[data-connu-telephone]').textContent = connu.telephone;
    }
    trouver('[data-champ="nom"]').hidden = connu !== null;
    trouver('[data-champ="telephone"]').hidden = connu !== null;
    trouver('[data-champ="quartier"]').hidden = !livraison || (connu !== null && connu.commune !== null);
  }

  function montrerJours(): void {
    const attendus = surCommande();
    const proposes = joursProposes(attendus.length > 0);
    if (!autreJour && !proposes.some(({ iso }) => iso === jour)) jour = proposes[0].iso;
    const bouton = (libelle: string, detail: string, choisi: boolean, action: () => void): HTMLButtonElement => {
      const element = creer('button', 'jours__jour', libelle);
      if (detail !== '') element.append(creer('small', '', detail));
      element.setAttribute('aria-pressed', String(choisi));
      element.addEventListener('click', () => {
        action();
        montrerErreur('date_souhaitee', '');
        montrerJours();
        if (autreJour) champDate.focus();
        else trouver('[data-jours] [aria-pressed="true"]').focus();
      });
      return element;
    };
    trouver('[data-jours]').replaceChildren(
      ...proposes.map(({ iso, libelle, detail }) =>
        bouton(libelle, detail, !autreJour && iso === jour, () => {
          autreJour = false;
          jour = iso;
        }),
      ),
      bouton('Un autre jour', '', autreJour, () => {
        autreJour = true;
      }),
    );
    trouver('[data-champ="date_souhaitee"]').hidden = !autreJour;
    champDate.min = proposes[0].iso;
    champDate.max = ajouterJours(new Date().toISOString().slice(0, 10), JOURS_MAXIMUM);
    const aide = trouver('[data-sur-commande]');
    aide.hidden = attendus.length === 0;
    aide.textContent = `Sur commande : ${attendus.map(nomForme).join(' ; ')}. Nous confirmons le jour par téléphone.`;
  }

  trouver('[data-ouvrir]').addEventListener('click', () => ouvrir('panier'));
  trouver('[data-continuer]').addEventListener('click', () => ouvrir('coordonnees'));
  trouver('[data-revenir]').addEventListener('click', () => ouvrir('panier'));
  [feuille, fenetreFormes].forEach((fenetre) =>
    fenetre.addEventListener('click', (evenement) => {
      const cible = evenement.target as Element;
      if (cible === fenetre || cible.closest('[data-fermer]')) fenetre.close();
    }),
  );

  // ---------- Vérification et envoi ----------
  function verifier(nom: string): string {
    const champ = formulaire.querySelector<HTMLElement>(`[data-champ="${nom}"]`);
    if (nom === 'date_souhaitee') return autreJour ? erreurJour(champDate.value, surCommande().length > 0) : '';
    if (champ?.hidden) return '';
    const texte = valeur(nom);
    if (nom === 'nom' && Array.from(texte).length < 2) return 'Indiquez votre nom.';
    if (nom === 'telephone' && !/^(\+225|00225)?\d{10}$/.test(texte.replace(/[\s.\-()]/g, ''))) {
      return 'Indiquez un numéro à 10 chiffres.';
    }
    if (nom === 'quartier' && Array.from(texte).length < 2) return 'Indiquez votre commune et votre quartier.';
    return '';
  }

  function montrerErreur(nom: string, message: string): void {
    trouver(`[data-erreur="${nom}"]`).textContent = message;
    const champ = nom === 'date_souhaitee' ? champDate : trouver(`[name="${nom}"]`);
    if (message === '') champ.removeAttribute('aria-invalid');
    else champ.setAttribute('aria-invalid', 'true');
  }

  function montrerAlerte(message: string): void {
    trouver('[data-alerte-texte]').textContent = message;
    trouver('[data-alerte]').hidden = message === '';
    const secours = trouver<HTMLAnchorElement>('[data-secours]');
    if (message === '') {
      secours.removeAttribute('href'); // le lien contient les coordonnées saisies
      return;
    }
    // En secours, la commande part par WhatsApp : l'équipe la lit dans la conversation
    secours.href = lienWhatsApp(
      'Commander',
      [
        'Je souhaite commander :',
        ...Array.from(panier, ([id, quantite]) => `- ${quantite} x ${nomForme(formes.get(id)!)}`),
        `Total estimé : ${totalPanier(lignes())}`,
        ...(connu ? [] : [`Nom : ${valeur('nom')}`, `Téléphone : ${valeur('telephone')}`]),
        valeur('mode') === 'livraison' ? `Livraison : ${valeur('quartier') || connu?.commune || ''}` : 'Retrait sur place',
      ].join('\n'),
    );
  }

  const CHAMPS = ['nom', 'telephone', 'quartier', 'date_souhaitee'];
  formulaire.addEventListener('input', (evenement) => {
    const champ = evenement.target as HTMLInputElement;
    if (champ.name === 'mode') {
      montrerCoordonnees();
      montrerErreur('quartier', '');
      return;
    }
    const nom = champ === champDate ? 'date_souhaitee' : champ.name;
    if (champ.getAttribute('aria-invalid') === 'true') montrerErreur(nom, verifier(nom));
  });

  async function appeler(corps: Record<string, unknown>): Promise<{ statut: number; resultat: Reponse }> {
    const reponse = await fetch(racine.dataset.urlCommande ?? '', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corps),
      signal: AbortSignal.timeout(DELAI_ENVOI_MS),
    });
    return { statut: reponse.status, resultat: (await reponse.json().catch(() => ({}))) as Reponse };
  }

  /** Même contenu renvoyé après une coupure : même clé, donc une seule commande enregistrée. */
  function cleEnvoi(contenu: string): string {
    if (envoi.contenu !== contenu) envoi = { contenu, cle: crypto.randomUUID() };
    return envoi.cle;
  }

  formulaire.addEventListener('submit', async (evenement) => {
    evenement.preventDefault();
    if (enCours || panier.size === 0) return;
    montrerAlerte('');
    // La page a pu rester ouverte toute la nuit : « Aujourd'hui » n'est peut-être plus proposé
    if (!autreJour && !joursProposes(surCommande().length > 0).some(({ iso }) => iso === jour)) {
      montrerJours();
      montrerErreur('date_souhaitee', 'Vérifiez le jour proposé, puis envoyez.');
      return;
    }
    CHAMPS.forEach((nom) => montrerErreur(nom, verifier(nom)));
    const invalide = formulaire.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (invalide) {
      invalide.focus();
      return;
    }

    const livraison = valeur('mode') === 'livraison';
    const date = autreJour ? champDate.value : jour;
    const prenom = connu ? connu.prenom : valeur('nom').split(/\s+/)[0];
    const contenu = {
      ...(connu ? { reprendre: true } : { nom: valeur('nom'), telephone: valeur('telephone') }),
      mode: valeur('mode'),
      quartier: livraison ? valeur('quartier') : '',
      date_souhaitee: date,
      consentement: true,
      site_web: valeur('site_web'),
      jeton,
      provenance,
      lignes: Array.from(panier, ([forme_id, quantite]) => ({ forme_id, quantite })),
    };
    enCours = true;
    envoyer.setAttribute('aria-disabled', 'true');
    envoyer.textContent = 'Envoi en cours…';
    try {
      const { statut, resultat } = await appeler({ ...contenu, cle_envoi: cleEnvoi(JSON.stringify(contenu)) });
      if (statut !== 200 || resultat.ok !== true || !resultat.commande) {
        if (resultat.erreurs?.nom && connu) {
          connu = null; // commande précédente annulée ou trop ancienne : on redemande les coordonnées
          montrerCoordonnees();
        }
        Object.entries(resultat.erreurs ?? {}).forEach(([nom, message]) => {
          if (CHAMPS.includes(nom)) montrerErreur(nom, message);
        });
        montrerAlerte(resultat.message ?? "L'envoi a échoué. Vous pouvez envoyer votre commande sur WhatsApp.");
        if (statut === 409) await relirePrix().catch(() => undefined);
        return;
      }
      terminer(resultat.commande, prenom, date);
    } catch {
      montrerAlerte('Connexion impossible. Réessayez : votre commande est gardée sur ce téléphone.');
    } finally {
      enCours = false;
      envoyer.removeAttribute('aria-disabled');
      envoyer.textContent = `Envoyer · ${totalPanier(lignes())}`;
    }
  });

  function terminer(commande: { numero: string; lignes: LignePanier[] }, prenom: string, date: string): void {
    trouver('[data-fin-titre]').textContent = `Merci ${prenom}, votre commande est bien reçue.`;
    const livraison = valeur('mode') === 'livraison';
    trouver('[data-fin-suivi]').hidden = jeton === '';
    trouver('[data-fin-simple]').hidden = jeton !== '';
    // Le numéro dans le message : l'équipe retrouve la commande, et le lien de commande n'est pas renvoyé
    const question = trouver<HTMLAnchorElement>('[data-fin-question]');
    const adresse = new URL(question.href);
    adresse.searchParams.set('text', `Bonjour, j'ai une question sur ma commande ${commande.numero}.`);
    question.href = adresse.href;
    trouver('[data-fin-numero]').textContent = commande.numero;
    trouver('[data-fin-total]').textContent = `${totalPanier(commande.lignes)}${livraison ? ', hors livraison' : ''}`;
    trouver('[data-fin-jour]').textContent = `${livraison ? 'Livraison souhaitée' : 'Retrait souhaité'} : ${jourLong(date)}`;
    envoi = { contenu: '', cle: '' };
    panier.clear();
    actualiser();
    formulaire.reset();
    autreJour = false;
    feuille.close();
    trouver('[data-choix]').hidden = true;
    trouver('[data-fin]').hidden = false;
    window.scrollTo(0, 0);
    trouver('[data-fin-titre]').focus();
    reconnaitre().catch(() => undefined);
  }

  trouver('[data-nouvelle]').addEventListener('click', () => {
    trouver('[data-fin]').hidden = true;
    trouver('[data-choix]').hidden = false;
    window.scrollTo(0, 0);
  });

  // ---------- Prix et disponibilités en direct ----------
  async function relirePrix(): Promise<void> {
    const reponse = await fetch(
      `${import.meta.env.PUBLIC_SUPABASE_URL}/rest/v1/produit_formes?select=id,prix_fcfa,disponibilite`,
      { headers: { apikey: import.meta.env.PUBLIC_SUPABASE_ANON_KEY ?? '' } },
    );
    if (!reponse.ok) return;
    const lues = (await reponse.json()) as Pick<Forme, 'id' | 'prix_fcfa' | 'disponibilite'>[];
    const directes = new Map(lues.map((forme) => [forme.id, forme]));
    const retirees: string[] = [];
    formes.forEach((forme, id) => {
      const directe = directes.get(id);
      forme.enVente = directe !== undefined;
      if (directe) Object.assign(forme, { prix_fcfa: directe.prix_fcfa, disponibilite: directe.disponibilite });
      else if (panier.delete(id)) retirees.push(nomForme(forme));
    });
    actualiser();
    if (feuille.open && !formulaire.hidden) montrerJours();
    if (retirees.length === 0) return;
    const message = `Plus proposé, retiré de votre commande : ${retirees.join(', ')}.`;
    annoncer(message);
    if (panier.size === 0) feuille.close();
    else if (feuille.open) montrerAlerte(message);
  }

  actualiser();
  const carteDemandee = cartes.find((carte) => carte.dataset.id === demande);
  relirePrix()
    .catch(() => {
      // Hors connexion : les prix de la dernière publication restent affichés
    })
    .then(() => {
      if (carteDemandee) ajouterProduit(carteDemandee);
    });
  reconnaitre().catch(() => {
    // Client non reconnu : il saisit ses coordonnées
  });
}
