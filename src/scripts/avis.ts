// Page /avis : note d'une commande livrée. Le jeton du lien est retiré de la barre d'adresse dès l'ouverture.

interface CommandeLivree {
  numero: string;
  note: number | null;
  lignes: { produit: string; quantite: number }[];
}
interface Reponse {
  ok?: boolean;
  message?: string;
  commande?: CommandeLivree;
}

const CLE_JETON = 'madal-avis';
const JETON = /^[A-Za-z0-9_-]{22}$/;
const DELAI_MS = 30_000;

const zone = document.querySelector<HTMLElement>('[data-avis]');
if (zone) void demarrer(zone);

function lireJeton(): string {
  const recu = new URLSearchParams(location.hash.slice(1)).get('a') ?? '';
  if (location.hash !== '') history.replaceState(null, '', location.pathname);
  try {
    if (JETON.test(recu)) sessionStorage.setItem(CLE_JETON, recu);
    return sessionStorage.getItem(CLE_JETON) ?? '';
  } catch {
    return JETON.test(recu) ? recu : '';
  }
}

async function demarrer(racine: HTMLElement): Promise<void> {
  const trouver = <T extends HTMLElement = HTMLElement>(selecteur: string): T => {
    const element = racine.querySelector<T>(selecteur);
    if (!element) throw new Error(`Avis : ${selecteur} absent`);
    return element;
  };
  const formulaire = trouver<HTMLFormElement>('[data-formulaire]');
  const merci = trouver('[data-merci]');
  const invalide = trouver('[data-invalide]');
  const chargement = trouver('[data-chargement]');
  const erreur = trouver('[data-erreur]');
  const envoyer = trouver<HTMLButtonElement>('[data-envoyer]');
  const etoiles = Array.from(formulaire.querySelectorAll<HTMLInputElement>('[name="note"]'));
  const jeton = lireJeton();

  async function appeler(contenu: Record<string, unknown>): Promise<{ statut: number; corps: Reponse }> {
    const reponse = await fetch(racine.dataset.url ?? '', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jeton, ...contenu }),
      signal: AbortSignal.timeout(DELAI_MS),
    });
    return { statut: reponse.status, corps: (await reponse.json().catch(() => ({}))) as Reponse };
  }

  function montrer(vue: HTMLElement): void {
    [formulaire, merci, invalide, chargement].forEach((autre) => (autre.hidden = autre !== vue));
    vue.querySelector<HTMLElement>('[tabindex="-1"]')?.focus();
  }

  function noteChoisie(): number {
    return Number(etoiles.find((etoile) => etoile.checked)?.value ?? 0);
  }

  etoiles.forEach((etoile) =>
    etoile.addEventListener('change', () => {
      const note = noteChoisie();
      etoiles.forEach((autre) => autre.closest('label')?.classList.toggle('avis-notes__pleine', Number(autre.value) <= note));
      trouver('[data-choix]').textContent = `${note} sur 5 : ${(etoile.dataset.libelle ?? '').toLowerCase()}`;
      erreur.textContent = '';
    }),
  );

  formulaire.addEventListener('submit', async (evenement) => {
    evenement.preventDefault();
    if (envoyer.disabled) return;
    const note = noteChoisie();
    if (note === 0) {
      erreur.textContent = 'Touchez une étoile pour donner votre note.';
      etoiles[0]?.focus();
      return;
    }
    erreur.textContent = '';
    envoyer.disabled = true;
    envoyer.textContent = 'Envoi en cours…';
    try {
      const { statut, corps } = await appeler({
        action: 'envoyer',
        note,
        commentaire: trouver<HTMLTextAreaElement>('[name="commentaire"]').value,
      });
      if (corps.ok === true) montrer(merci);
      else if (statut === 404) montrer(invalide);
      else erreur.textContent = corps.message ?? "L'envoi a échoué. Réessayez.";
    } catch {
      erreur.textContent = "L'envoi a échoué. Vérifiez votre connexion et réessayez.";
    } finally {
      envoyer.disabled = false;
      envoyer.textContent = 'Envoyer';
    }
  });

  if (!JETON.test(jeton)) return montrer(invalide);
  try {
    const { statut, corps } = await appeler({ action: 'lire' });
    if (statut === 404) return montrer(invalide);
    if (!corps.commande) throw new Error(corps.message);
    const { numero, lignes, note } = corps.commande;
    if (note !== null) return montrer(merci);
    const produits = lignes.map((ligne) => `${ligne.quantite} × ${ligne.produit}`).join(', ');
    trouver('[data-commande-texte]').textContent = `${produits}, commande ${numero}`;
    montrer(formulaire);
  } catch {
    chargement.textContent = 'Le site ne répond pas. Vérifiez votre connexion, puis rouvrez le lien.';
  }
}

export {};
