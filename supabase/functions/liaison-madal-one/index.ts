// Edge Function liaison-madal-one : échanges avec l'ERP Madal One (one.madalgroup.ci).
// Contrat complet : docs/liaison-madal-one.md
//
// 1. Appel de serveur à serveur uniquement : aucun en-tête CORS, un navigateur ne peut pas l'utiliser.
// 2. Signature HMAC-SHA256 de « horodatage.corps » avec le secret MADAL_ONE_SECRET.
// 3. Horodatage de plus de 5 minutes refusé (rejeu d'un ancien message).
// 4. Quatre actions, chacune répétable sans effet de bord.

import { createClient } from 'npm:@supabase/supabase-js@2';

const ECART_MAXIMUM_S = 300;
const TAILLE_MAXIMUM = 256 * 1024;
const PRODUITS_MAXIMUM = 500;
const CODE = /^[A-Z0-9][A-Z0-9-]{1,29}$/;
const NUMERO = /^WEB-\d{4}-\d{5,}$/;
const DISPONIBILITES = ['disponible', 'stock_limite', 'sur_commande'];
const STATUTS = ['confirmee', 'en_preparation', 'livree', 'annulee'];

const supabase = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  { auth: { persistSession: false, autoRefreshToken: false } },
);

function repondre(statut: number, corps: unknown): Response {
  return new Response(JSON.stringify(corps), {
    status: statut,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

const refuser = (statut: number, message: string): Response => repondre(statut, { ok: false, message });

async function signatureValide(secret: string, horodatage: string, corps: string, signature: string): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/.test(signature)) return false;
  const encodeur = new TextEncoder();
  const cle = await crypto.subtle.importKey(
    'raw',
    encodeur.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const octets = Uint8Array.from(signature.match(/../g) ?? [], (paire) => parseInt(paire, 16));
  // crypto.subtle.verify compare en temps constant
  return await crypto.subtle.verify('HMAC', cle, octets, encodeur.encode(`${horodatage}.${corps}`));
}

function estObjet(valeur: unknown): valeur is Record<string, unknown> {
  return typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur);
}

function produitValide(produit: unknown): boolean {
  if (!estObjet(produit)) return false;
  if (typeof produit.code !== 'string' || !CODE.test(produit.code)) return false;
  if (typeof produit.disponibilite !== 'string' || !DISPONIBILITES.includes(produit.disponibilite)) return false;
  if (!('prix_fcfa' in produit) || produit.prix_fcfa === null) return true;
  const prix = produit.prix_fcfa;
  return typeof prix === 'number' && Number.isInteger(prix) && prix > 0 && prix <= 100_000_000;
}

async function appeler(fonction: string, parametres: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await supabase.rpc(fonction, parametres);
  if (error) throw new Error(`${fonction} : ${error.message}`);
  return data;
}

function selonResultat(resultat: unknown): Response {
  if (resultat === 'ok') return repondre(200, { ok: true });
  if (resultat === 'introuvable') return refuser(404, 'Commande introuvable.');
  if (resultat === 'deja_transmise') return refuser(409, 'Commande déjà reprise sous une autre référence.');
  return refuser(409, 'Commande livrée ou annulée : son statut ne change plus.');
}

async function traiter(message: Record<string, unknown>, horodatage: number): Promise<Response> {
  switch (message.action) {
    case 'publier_produits': {
      const produits = message.produits;
      if (!Array.isArray(produits) || produits.length === 0 || produits.length > PRODUITS_MAXIMUM) {
        return refuser(400, `De 1 à ${PRODUITS_MAXIMUM} produits attendus.`);
      }
      const erreur = produits.findIndex((produit) => !produitValide(produit));
      if (erreur !== -1) return refuser(400, `Produit n° ${erreur + 1} invalide : aucun produit modifié.`);
      if (new Set(produits.map((produit) => produit.code)).size !== produits.length) {
        return refuser(400, 'Code en double : aucun produit modifié.');
      }
      const bilan = await appeler('liaison_publier_produits', {
        p_emis_le: new Date(horodatage * 1000).toISOString(),
        p_produits: produits,
      });
      return repondre(200, { ok: true, bilan });
    }
    case 'lire_commandes':
      return repondre(200, { ok: true, commandes: await appeler('liaison_lire_commandes', {}) });
    case 'accuser_commande': {
      const { numero, ref_erp: ref } = message;
      if (typeof numero !== 'string' || !NUMERO.test(numero)) return refuser(400, 'Numéro invalide.');
      if (typeof ref !== 'string' || !/^[A-Za-z0-9-]{3,40}$/.test(ref)) return refuser(400, 'Référence invalide.');
      return selonResultat(await appeler('liaison_accuser_commande', { p_numero: numero, p_ref_erp: ref }));
    }
    case 'changer_statut': {
      const { numero, statut } = message;
      if (typeof numero !== 'string' || !NUMERO.test(numero)) return refuser(400, 'Numéro invalide.');
      if (typeof statut !== 'string' || !STATUTS.includes(statut)) return refuser(400, 'Statut invalide.');
      return selonResultat(await appeler('liaison_changer_statut', { p_numero: numero, p_statut: statut }));
    }
    default:
      return refuser(400, 'Action inconnue.');
  }
}

Deno.serve(async (requete) => {
  if (requete.method !== 'POST') return refuser(405, 'Méthode non autorisée.');

  const secret = Deno.env.get('MADAL_ONE_SECRET') ?? '';
  if (secret.length < 32) {
    console.error('MADAL_ONE_SECRET absent ou trop court (32 caractères minimum).');
    return refuser(503, 'Liaison non configurée.');
  }

  if (Number(requete.headers.get('content-length') ?? 0) > TAILLE_MAXIMUM) return refuser(413, 'Message trop long.');
  const corps = await requete.text();
  if (corps.length > TAILLE_MAXIMUM) return refuser(413, 'Message trop long.');

  const horodatage = requete.headers.get('x-madal-horodatage') ?? '';
  const signature = requete.headers.get('x-madal-signature') ?? '';
  const recent = /^\d{10}$/.test(horodatage) && Math.abs(Date.now() / 1000 - Number(horodatage)) <= ECART_MAXIMUM_S;
  if (!recent || !(await signatureValide(secret, horodatage, corps, signature))) {
    return refuser(401, 'Signature refusée.');
  }

  let message: unknown;
  try {
    message = JSON.parse(corps);
  } catch {
    return refuser(400, 'JSON invalide.');
  }
  if (!estObjet(message)) return refuser(400, 'JSON invalide.');

  try {
    return await traiter(message, Number(horodatage));
  } catch (erreur) {
    console.error('Liaison Madal One :', erreur instanceof Error ? erreur.message : erreur);
    return refuser(500, 'Erreur du serveur, réessayez plus tard.');
  }
});
