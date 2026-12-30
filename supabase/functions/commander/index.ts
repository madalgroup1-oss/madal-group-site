// Edge Function commander : réception des commandes des pages Distribution et /commande.
//
// 1. CORS limité aux origines de ORIGINE_AUTORISEE.
// 2. Champ piège rempli : réponse « succès » sans rien enregistrer.
// 3. Validation serveur ; les prix ne sont jamais lus dans la requête, mais en base.
// 4. Limite de 10 commandes par heure et par IP (adresse hachée, jamais stockée en clair). Plus large que
//    pour les demandes : en Côte d'Ivoire, beaucoup d'abonnés mobiles partagent la même adresse.
// 5. Enregistrement en une transaction par enregistrer_commande(), avec un numéro WEB-AAAA-00001.
// 6. Email de notification via Resend (un échec d'envoi n'annule pas la commande).
// 7. Lien personnel WhatsApp (/commande#c=…) : l'action « reconnaitre » rend le prénom, un numéro masqué, la
//    commune et la dernière commande. Les coordonnées complètes ne sortent jamais : avec « reprendre », elles
//    sont relues ici. Le lien peut être transféré à un tiers, il ne doit rien révéler de plus.

import { createClient } from 'npm:@supabase/supabase-js@2';

const LIMITE_PAR_HEURE = 10;
const TAILLE_MAXIMUM = 20 * 1024;
const LIGNES_MAXIMUM = 50;
const JOURS_MAXIMUM = 60;
const JETON = /^[A-Za-z0-9_-]{22}$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const supabase = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const ORIGINES = (Deno.env.get('ORIGINE_AUTORISEE') ?? '')
  .split(',')
  .map((origine) => origine.trim())
  .filter((origine) => origine !== '');

interface LigneCommande {
  produit: string;
  forme: string;
  unite: string;
  quantite: number;
  prix_unitaire_fcfa: number | null;
}

interface Client {
  nom: string;
  telephone: string;
  mode: 'livraison' | 'retrait';
  quartier: string | null;
  lignes: { forme_id: string; quantite: number }[];
}

interface Commande {
  numero: string;
  deja_enregistree: boolean;
  total_estime_fcfa: number;
  prix_a_confirmer: boolean;
  lignes: LigneCommande[];
}

function entetesCors(origine: string | null): Record<string, string> {
  const entetes: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (origine !== null && ORIGINES.includes(origine)) {
    entetes['Access-Control-Allow-Origin'] = origine;
  }
  return entetes;
}

function repondre(statut: number, corps: unknown, origine: string | null): Response {
  return new Response(JSON.stringify(corps), {
    status: statut,
    headers: { ...entetesCors(origine), 'Content-Type': 'application/json; charset=utf-8' },
  });
}

/** Téléphone ivoirien normalisé « 07 87 45 76 18 », ou null (même règle que submit-demande). */
function normaliserTelephone(saisie: string): string | null {
  let chiffres = saisie.replace(/[\s.\-()]/g, '');
  if (chiffres.startsWith('+225')) chiffres = chiffres.slice(4);
  else if (chiffres.startsWith('00225')) chiffres = chiffres.slice(5);
  if (!/^\d{10}$/.test(chiffres)) return null;
  return chiffres.replace(/(\d{2})(?=\d)/g, '$1 ');
}

function longueurEntre(valeur: string, min: number, max: number): boolean {
  const longueur = Array.from(valeur).length;
  return longueur >= min && longueur <= max;
}

async function sha256(texte: string): Promise<string> {
  const empreinte = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte));
  return Array.from(new Uint8Array(empreinte), (octet) => octet.toString(16).padStart(2, '0')).join('');
}

const hacherIp = (ip: string): Promise<string> => sha256(`${Deno.env.get('IP_HASH_SEL') ?? ''}:${ip}`);

/** Client déjà venu avec ce lien, ou null. */
async function clientConnu(clientHash: string): Promise<Client | null> {
  const { data, error } = await supabase.rpc('client_de_commande', { p_client_hash: clientHash });
  if (error) throw new Error(`client_de_commande : ${error.message}`);
  return data as Client | null;
}

/** Ce que le porteur du lien a le droit de voir. */
function masquer(client: Client): Record<string, unknown> {
  const chiffres = client.telephone.split(' ');
  return {
    prenom: client.nom.split(/\s+/)[0].slice(0, 30),
    telephone: `${chiffres[0]} •• •• •• ${chiffres.at(-1)}`,
    commune: client.quartier === null ? null : client.quartier.trim().split(/[\s,;/]+/)[0].slice(0, 30),
    mode: client.mode,
    lignes: client.lignes,
  };
}

/** Jour ouvré (lundi à vendredi), d'aujourd'hui à 60 jours. Abidjan est à l'heure UTC. */
function jourValide(valeur: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valeur)) return false;
  const jour = new Date(`${valeur}T00:00:00Z`);
  if (Number.isNaN(jour.getTime()) || jour.toISOString().slice(0, 10) !== valeur) return false;
  const ecart = (jour.getTime() - Date.parse(new Date().toISOString().slice(0, 10))) / 86_400_000;
  return ecart >= 0 && ecart <= JOURS_MAXIMUM && jour.getUTCDay() >= 1 && jour.getUTCDay() <= 5;
}

function adresseIp(requete: Request): string {
  return (
    requete.headers.get('cf-connecting-ip') ??
    requete.headers.get('x-real-ip') ??
    requete.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'inconnue'
  );
}

/** Lignes du panier vérifiées, ou null si l'une d'elles est invalide. */
function lireLignes(valeur: unknown): { forme_id: string; quantite: number }[] | null {
  if (!Array.isArray(valeur) || valeur.length === 0 || valeur.length > LIGNES_MAXIMUM) return null;
  const lignes: { forme_id: string; quantite: number }[] = [];
  for (const ligne of valeur) {
    const forme = ligne?.forme_id;
    const quantite = ligne?.quantite;
    if (typeof forme !== 'string' || !UUID.test(forme)) return null;
    if (!Number.isInteger(quantite) || quantite < 1 || quantite > 999) return null;
    lignes.push({ forme_id: forme.toLowerCase(), quantite });
  }
  return new Set(lignes.map((ligne) => ligne.forme_id)).size === lignes.length ? lignes : null;
}

const fcfa = (montant: number): string => `${String(montant).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;

async function notifier(commande: Commande, client: Record<string, string>): Promise<void> {
  const cle = Deno.env.get('RESEND_API_KEY');
  if (!cle) {
    console.warn('RESEND_API_KEY absente : email non envoyé.');
    return;
  }
  const lignes = commande.lignes.map(
    (ligne) =>
      `- ${ligne.quantite} x ${ligne.produit}, ${ligne.forme} (${ligne.unite}) : ${
        ligne.prix_unitaire_fcfa === null ? 'prix à confirmer' : fcfa(ligne.prix_unitaire_fcfa * ligne.quantite)
      }`,
  );
  const texte = [
    `Commande ${commande.numero}`,
    '',
    ...Object.entries(client).map(([libelle, valeur]) => `${libelle} : ${valeur}`),
    '',
    ...lignes,
    '',
    `Total estimé : ${fcfa(commande.total_estime_fcfa)}${commande.prix_a_confirmer ? ' + prix à confirmer' : ''}`,
    '',
    'À traiter dans l’administration du site, onglet Commandes.',
  ].join('\n');
  const reponse = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${cle}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: Deno.env.get('EMAIL_EXPEDITEUR'),
      to: [Deno.env.get('EMAIL_NOTIFICATION') ?? 'madalgroup1@gmail.com'],
      subject: `[Commande] ${commande.numero} — ${client.Nom}`,
      text: texte,
    }),
  });
  if (!reponse.ok) throw new Error(`Resend ${reponse.status} : ${await reponse.text()}`);
}

Deno.serve(async (requete) => {
  const origine = requete.headers.get('origin');

  if (requete.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: entetesCors(origine) });
  }
  if (requete.method !== 'POST') {
    return repondre(405, { ok: false, message: 'Méthode non autorisée.' }, origine);
  }
  if (origine === null || !ORIGINES.includes(origine)) {
    return repondre(403, { ok: false, message: 'Origine non autorisée.' }, origine);
  }

  const corps = await requete.text();
  if (corps.length > TAILLE_MAXIMUM) {
    return repondre(413, { ok: false, message: 'Commande trop longue.' }, origine);
  }
  let donnees: Record<string, unknown>;
  try {
    const lues = JSON.parse(corps);
    if (typeof lues !== 'object' || lues === null || Array.isArray(lues)) throw new Error('objet attendu');
    donnees = lues;
  } catch {
    return repondre(400, { ok: false, message: 'Commande illisible.' }, origine);
  }
  const texte = (nom: string): string => {
    const valeur = donnees[nom];
    return typeof valeur === 'string' ? valeur.trim() : '';
  };

  // Champ piège : invisible pour un humain, rempli par les robots
  if (texte('site_web') !== '') return repondre(200, { ok: true }, origine);

  // ---------- Lien personnel ----------
  const jeton = texte('jeton');
  const clientHash = JETON.test(jeton) ? await sha256(jeton) : null;
  let connu: Client | null = null;
  if (clientHash !== null && (donnees.action === 'reconnaitre' || donnees.reprendre === true)) {
    try {
      connu = await clientConnu(clientHash);
    } catch (erreur) {
      console.error('Reconnaissance impossible :', erreur instanceof Error ? erreur.message : erreur);
      return repondre(500, { ok: false, message: 'Erreur du serveur, réessayez plus tard.' }, origine);
    }
  }
  if (donnees.action === 'reconnaitre') {
    return repondre(200, { ok: true, client: connu === null ? null : masquer(connu) }, origine);
  }

  // ---------- Validation ----------
  const erreurs: Record<string, string> = {};
  const nom = connu?.nom ?? texte('nom');
  if (!longueurEntre(nom, 2, 100)) erreurs.nom = 'Indiquez votre nom (2 à 100 caractères).';
  const telephone = normaliserTelephone(connu?.telephone ?? texte('telephone'));
  if (telephone === null) erreurs.telephone = 'Indiquez un numéro ivoirien à 10 chiffres (ex. 07 87 45 76 18).';
  const mode = texte('mode');
  if (mode !== 'livraison' && mode !== 'retrait') erreurs.mode = 'Choisissez la livraison ou le retrait.';
  const quartier = mode === 'livraison' ? texte('quartier') || (connu?.quartier ?? '') : '';
  if (mode === 'livraison' && !longueurEntre(quartier, 2, 150)) {
    erreurs.quartier = 'Indiquez votre commune et votre quartier (2 à 150 caractères).';
  }
  const commentaire = texte('commentaire');
  if (!longueurEntre(commentaire, 0, 1000)) erreurs.commentaire = 'Précisions trop longues (1 000 caractères maximum).';
  const jour = texte('date_souhaitee');
  if (jour !== '' && !jourValide(jour)) erreurs.date_souhaitee = 'Choisissez un jour à venir, du lundi au vendredi.';
  const cleEnvoi = texte('cle_envoi');
  if (donnees.consentement !== true) erreurs.consentement = 'Votre accord est nécessaire pour traiter la commande.';
  if (Object.keys(erreurs).length > 0 || telephone === null) {
    return repondre(422, { ok: false, message: 'Certains champs sont à corriger.', erreurs }, origine);
  }
  const lignes = lireLignes(donnees.lignes);
  if (lignes === null) {
    return repondre(422, { ok: false, message: 'Le panier est vide ou invalide.' }, origine);
  }

  // ---------- Limite d'envois ----------
  const ipHash = await hacherIp(adresseIp(requete));
  const { count, error: erreurComptage } = await supabase
    .from('commandes')
    .select('id', { count: 'exact', head: true })
    .eq('ip_hash', ipHash)
    .gte('cree_le', new Date(Date.now() - 60 * 60 * 1000).toISOString());
  if (erreurComptage) {
    console.error('Comptage des commandes impossible :', erreurComptage.message);
    return repondre(500, { ok: false, message: 'Erreur du serveur, réessayez plus tard.' }, origine);
  }
  if ((count ?? 0) >= LIMITE_PAR_HEURE) {
    return repondre(
      429,
      { ok: false, message: 'Trop de commandes envoyées depuis cette connexion. Passez votre commande sur WhatsApp.' },
      origine,
    );
  }

  // ---------- Enregistrement ----------
  const { data, error } = await supabase.rpc('enregistrer_commande', {
    p_nom: nom,
    p_telephone: telephone,
    p_mode: mode,
    p_quartier: quartier,
    p_commentaire: commentaire,
    p_consentement: true,
    p_ip_hash: ipHash,
    p_lignes: lignes,
    p_date_souhaitee: jour === '' ? null : jour,
    p_client_hash: clientHash,
    p_cle_envoi: UUID.test(cleEnvoi) ? cleEnvoi : null,
    p_provenance: texte('provenance') === 'facebook' ? 'facebook' : 'site',
  });
  if (error) {
    if (error.message.includes('produit_indisponible')) {
      return repondre(
        409,
        { ok: false, message: 'Un produit de votre panier n’est plus proposé. Actualisez la page puis vérifiez votre commande.' },
        origine,
      );
    }
    console.error('Enregistrement de la commande impossible :', error.message);
    return repondre(500, { ok: false, message: 'Erreur du serveur, réessayez plus tard.' }, origine);
  }
  const commande = data as Commande;

  // ---------- Email (la commande est déjà enregistrée) ----------
  try {
    if (!commande.deja_enregistree) {
      await notifier(commande, {
        Nom: nom,
        Téléphone: telephone,
        Remise: mode === 'livraison' ? `livraison, ${quartier}` : 'retrait sur place',
        ...(jour === '' ? {} : { 'Jour souhaité': jour.split('-').reverse().join('/') }),
        Précisions: commentaire || 'aucune',
      });
    }
  } catch (erreur) {
    console.error('Email non envoyé :', erreur);
  }

  return repondre(200, { ok: true, commande }, origine);
});
