// Edge Function avis : page /avis, ouverte par le lien personnel envoyé après une livraison.
//
// 1. CORS limité aux origines de ORIGINE_AUTORISEE.
// 2. Le lien (#a=…) porte un jeton de 128 bits ; la base n'en garde que l'empreinte, valable 60 jours.
// 3. Un seul avis par commande livrée, non modifiable. Rien n'est publié avant la décision de l'équipe, et jamais le nom.
// 4. Le porteur du lien ne voit que le numéro de commande et les produits.

import { createClient } from 'npm:@supabase/supabase-js@2';

const TAILLE_MAXIMUM = 8 * 1024;
const JETON = /^[A-Za-z0-9_-]{22}$/;

const supabase = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const ORIGINES = (Deno.env.get('ORIGINE_AUTORISEE') ?? '')
  .split(',')
  .map((origine) => origine.trim())
  .filter((origine) => origine !== '');

function repondre(statut: number, corps: unknown, origine: string | null): Response {
  const entetes: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Max-Age': '86400',
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  if (origine !== null && ORIGINES.includes(origine)) entetes['Access-Control-Allow-Origin'] = origine;
  return new Response(corps === null ? null : JSON.stringify(corps), { status: statut, headers: entetes });
}

async function sha256(texte: string): Promise<string> {
  const empreinte = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte));
  return Array.from(new Uint8Array(empreinte), (octet) => octet.toString(16).padStart(2, '0')).join('');
}

async function appeler(fonction: string, parametres: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await supabase.rpc(fonction, parametres);
  if (error) throw new Error(`${fonction} : ${error.message}`);
  return data;
}

Deno.serve(async (requete) => {
  const origine = requete.headers.get('origin');
  const refuser = (statut: number, message: string): Response => repondre(statut, { ok: false, message }, origine);

  if (requete.method === 'OPTIONS') return repondre(204, null, origine);
  if (requete.method !== 'POST') return refuser(405, 'Méthode non autorisée.');
  if (origine === null || !ORIGINES.includes(origine)) return refuser(403, 'Origine non autorisée.');

  const corps = await requete.text();
  if (corps.length > TAILLE_MAXIMUM) return refuser(413, 'Message trop long.');
  let donnees: Record<string, unknown>;
  try {
    const lues = JSON.parse(corps);
    if (typeof lues !== 'object' || lues === null || Array.isArray(lues)) throw new Error('objet attendu');
    donnees = lues;
  } catch {
    return refuser(400, 'Message illisible.');
  }

  const inconnu = (): Response => refuser(404, "Ce lien n'est plus valable.");
  if (typeof donnees.jeton !== 'string' || !JETON.test(donnees.jeton)) return inconnu();

  try {
    const jeton = await sha256(donnees.jeton);
    switch (donnees.action) {
      case 'lire': {
        const commande = await appeler('avis_lire', { p_jeton_hash: jeton });
        return commande === null ? inconnu() : repondre(200, { ok: true, commande }, origine);
      }
      case 'envoyer': {
        const { note, commentaire } = donnees;
        if (typeof note !== 'number' || !Number.isInteger(note) || note < 1 || note > 5) {
          return refuser(422, 'Choisissez une note de 1 à 5 étoiles.');
        }
        if (typeof commentaire !== 'string' || Array.from(commentaire.trim()).length > 600) {
          return refuser(422, 'Votre message est trop long (600 caractères maximum).');
        }
        const resultat = await appeler('avis_enregistrer', {
          p_jeton_hash: jeton,
          p_note: note,
          p_commentaire: commentaire,
        });
        if (resultat === 'introuvable') return inconnu();
        return repondre(200, { ok: true, deja_recu: resultat === 'deja_recu' }, origine);
      }
      default:
        return refuser(400, 'Action inconnue.');
    }
  } catch (erreur) {
    console.error('Avis :', erreur instanceof Error ? erreur.message : erreur);
    return refuser(500, 'Erreur du serveur, réessayez plus tard.');
  }
});
