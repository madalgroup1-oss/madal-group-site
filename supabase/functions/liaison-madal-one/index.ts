// Edge Function liaison-madal-one : échanges avec l'ERP Madal One (one.madalgroup.ci).
// Contrat complet : docs/liaison-madal-one.md
//
// 1. Appel de serveur à serveur uniquement : aucun en-tête CORS, un navigateur ne peut pas l'utiliser.
// 2. Signature HMAC-SHA256 de « horodatage.corps » avec le secret MADAL_ONE_SECRET.
// 3. Horodatage de plus de 5 minutes refusé (rejeu d'un ancien message).
// 4. Chaque action est répétable sans effet de bord.

import { createClient } from 'npm:@supabase/supabase-js@2';

const ECART_MAXIMUM_S = 300;
const TAILLE_MAXIMUM = 1536 * 1024; // une photo de 1 Mo en base64, ou 500 fiches
const PHOTO_MAXIMUM = 1024 * 1024;
const PRODUITS_MAXIMUM = 500;
const CODE = /^[A-Z0-9][A-Z0-9-]{1,29}$/;
const CLE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const EMPREINTE = /^[0-9a-f]{32}$/;
const NUMERO = /^WEB-\d{4}-\d{5,}$/;
const DISPONIBILITES = ['disponible', 'stock_limite', 'sur_commande'];
const STATUTS = ['confirmee', 'en_preparation', 'livree', 'annulee'];
const STATUTS_AVIS = ['attente', 'publie', 'refuse', 'essai'];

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

const texteEntre = (valeur: unknown, mini: number, maxi: number): valeur is string =>
  typeof valeur === 'string' && valeur.trim() === valeur && valeur.length >= mini && valeur.length <= maxi;

function ficheValide(fiche: unknown): boolean {
  if (!produitValide(fiche)) return false;
  const f = fiche as Record<string, unknown>;
  return (
    typeof f.creer === 'boolean' &&
    typeof f.en_vente === 'boolean' &&
    texteEntre(f.cle, 2, 80) && CLE.test(f.cle) &&
    texteEntre(f.nom, 2, 120) &&
    texteEntre(f.forme, 2, 60) &&
    texteEntre(f.unite, 1, 40) &&
    (f.description === null || texteEntre(f.description, 1, 400)) &&
    (f.famille === null || (texteEntre(f.famille, 1, 80) && CLE.test(f.famille))) &&
    (f.photo === null || (typeof f.photo === 'string' && EMPREINTE.test(f.photo)))
  );
}

/** Octets d'une image WebP, ou null : le type est lu dans le contenu, jamais cru sur parole. */
function lireWebp(base64: unknown): Uint8Array | null {
  if (typeof base64 !== 'string' || base64.length > Math.ceil(PHOTO_MAXIMUM / 3) * 4) return null;
  let binaire: string;
  try {
    binaire = atob(base64);
  } catch {
    return null;
  }
  if (binaire.slice(0, 4) !== 'RIFF' || binaire.slice(8, 12) !== 'WEBP') return null;
  return Uint8Array.from(binaire, (caractere) => caractere.charCodeAt(0));
}

/** Régénère le site si le catalogue affiché a changé. Vrai si une génération vient d'être lancée. */
async function publierSite(): Promise<boolean> {
  if ((await appeler('liaison_publication_attendue', {})) !== true) return false;
  return await regenerer('Catalogue');
}

/** Lance la génération des pages et la note dans l'historique de /admin. */
async function regenerer(sujet: 'Catalogue' | 'Avis'): Promise<boolean> {
  const hook = Deno.env.get('CLOUDFLARE_DEPLOY_HOOK');
  let reussie = false;
  if (hook) {
    try {
      reussie = (await fetch(hook, { method: 'POST' })).ok;
    } catch (erreur) {
      console.error('Cloudflare injoignable :', erreur instanceof Error ? erreur.name : 'erreur');
    }
  }
  const message = reussie ? `${sujet} mis à jour par Madal One.` : `${sujet} Madal One : publication automatique en échec.`;
  const { error } = await supabase.from('publications').insert({ demandee_par: null, reussie, message });
  if (error) throw new Error(`publications : ${error.message}`);
  return reussie;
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
    case 'publier_fiches': {
      const fiches = message.fiches;
      if (!Array.isArray(fiches) || fiches.length === 0 || fiches.length > PRODUITS_MAXIMUM) {
        return refuser(400, `De 1 à ${PRODUITS_MAXIMUM} fiches attendues.`);
      }
      const erreur = fiches.findIndex((fiche) => !ficheValide(fiche));
      if (erreur !== -1) return refuser(400, `Fiche n° ${erreur + 1} invalide : aucune fiche modifiée.`);
      if (new Set(fiches.map((fiche) => fiche.code)).size !== fiches.length) {
        return refuser(400, 'Code en double : aucune fiche modifiée.');
      }
      const bilan = (await appeler('liaison_publier_fiches', {
        p_emis_le: new Date(horodatage * 1000).toISOString(),
        p_fiches: fiches,
      })) as Record<string, unknown>;
      if (bilan.perime === true) return refuser(409, 'Un envoi plus récent a déjà été reçu.');
      return repondre(200, { ok: true, bilan });
    }
    case 'envoyer_photo': {
      const { code, empreinte } = message;
      if (typeof code !== 'string' || !CODE.test(code)) return refuser(400, 'Code invalide.');
      if (typeof empreinte !== 'string' || !EMPREINTE.test(empreinte)) return refuser(400, 'Empreinte invalide.');
      const octets = lireWebp(message.contenu);
      if (octets === null) return refuser(400, 'Photo refusée : WebP de 1 Mo au plus.');
      const chemin = `produits/${code.toLowerCase()}-${empreinte.slice(0, 12)}.webp`;
      const { error } = await supabase.storage
        .from('media')
        .upload(chemin, octets, { contentType: 'image/webp', cacheControl: '31536000', upsert: true });
      if (error) throw new Error(`dépôt de la photo : ${error.message}`);
      const etat = await appeler('liaison_enregistrer_photo', { p_code: code, p_empreinte: empreinte, p_chemin: chemin });
      return repondre(200, { ok: true, etat });
    }
    case 'lire_rayons':
      return repondre(200, { ok: true, rayons: await appeler('liaison_lire_rayons', {}) });
    case 'publier_site':
      return repondre(200, { ok: true, lancee: await publierSite() });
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
    case 'ouvrir_avis': {
      const { numero, jeton_hash: jeton } = message;
      if (typeof numero !== 'string' || !NUMERO.test(numero)) return refuser(400, 'Numéro invalide.');
      if (typeof jeton !== 'string' || !/^[0-9a-f]{64}$/.test(jeton)) return refuser(400, 'Lien invalide.');
      const resultat = await appeler('liaison_ouvrir_avis', { p_numero: numero, p_jeton_hash: jeton });
      if (resultat === 'non_livree') return refuser(409, "La commande n'est pas encore livrée sur le site.");
      return selonResultat(resultat);
    }
    case 'lire_avis':
      return repondre(200, { ok: true, avis: await appeler('liaison_lire_avis', {}) });
    case 'accuser_avis': {
      const { numero } = message;
      if (typeof numero !== 'string' || !NUMERO.test(numero)) return refuser(400, 'Numéro invalide.');
      return selonResultat(await appeler('liaison_accuser_avis', { p_numero: numero }));
    }
    case 'regler_avis': {
      const { numero, statut } = message;
      if (typeof numero !== 'string' || !NUMERO.test(numero)) return refuser(400, 'Numéro invalide.');
      if (typeof statut !== 'string' || !STATUTS_AVIS.includes(statut)) return refuser(400, 'Statut invalide.');
      const resultat = await appeler('liaison_regler_avis', { p_numero: numero, p_statut: statut });
      if (resultat === 'introuvable') return refuser(404, 'Avis introuvable.');
      // Un échec de génération n'annule pas la décision : les pages suivent au plus tard dans la nuit
      return repondre(200, { ok: true, lancee: resultat === 'ok' && (await regenerer('Avis')) });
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
