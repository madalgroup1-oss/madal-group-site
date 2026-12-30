// Le visiteur arrive-t-il de Facebook ? Une seule information, « facebook », gardée jusqu'à la fermeture de l'onglet
// et transmise avec la commande. L'identifiant ajouté par Facebook (fbclid) est retiré de l'adresse, jamais conservé.

const CLE = 'madal-provenance';

/** Instagram ajoute le même identifiant : la page d'où vient le visiteur permet de l'écarter. */
function vientDeFacebook(): boolean {
  let hote = '';
  try {
    hote = new URL(document.referrer).hostname;
  } catch {
    // aucune page précédente, ou adresse masquée par le navigateur
  }
  if (/(^|\.)instagram\.com$/.test(hote)) return false;
  return /(^|\.)facebook\.com$/.test(hote) || new URLSearchParams(location.search).has('fbclid');
}

let facebook = vientDeFacebook();
try {
  if (facebook) sessionStorage.setItem(CLE, 'facebook');
  else facebook = sessionStorage.getItem(CLE) === 'facebook';
} catch {
  // stockage refusé : l'information vaut pour cette page seulement
}

if (new URLSearchParams(location.search).has('fbclid')) {
  const adresse = new URL(location.href);
  adresse.searchParams.delete('fbclid');
  history.replaceState(history.state, '', adresse);
}

export const provenance = facebook ? 'facebook' : '';
