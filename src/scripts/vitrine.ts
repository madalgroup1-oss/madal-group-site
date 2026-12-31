// Produits mis en avant (accueil, haut de Distribution).
// Un changement de prix dans Madal One ne republie pas le site : les prix sont relus en direct, comme sur /commande
import { prixProduit } from '../lib/format';

interface Forme {
  produit_id: string;
  unite: string;
  prix_fcfa: number | null;
}

async function relirePrix(cartes: HTMLElement[]): Promise<void> {
  const reponse = await fetch(
    `${import.meta.env.PUBLIC_SUPABASE_URL}/rest/v1/produit_formes?select=produit_id,unite,prix_fcfa`,
    { headers: { apikey: import.meta.env.PUBLIC_SUPABASE_ANON_KEY ?? '' } },
  );
  if (!reponse.ok) return;
  const formes = (await reponse.json()) as Forme[];
  cartes.forEach((carte) => {
    const prix = prixProduit(formes.filter((forme) => forme.produit_id === carte.dataset.vitrine));
    carte.hidden = prix === null; // retiré de la vente depuis la dernière publication
    if (prix !== null) carte.querySelector('[data-vitrine-prix]')!.textContent = prix;
  });
}

relirePrix(Array.from(document.querySelectorAll<HTMLElement>('[data-vitrine]'))).catch(() => {
  // Hors connexion : les prix de la dernière publication restent affichés
});
