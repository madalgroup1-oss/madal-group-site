// Défilé de produits de la page Distribution : avance seul, s'arrête dès que le visiteur s'en sert,
// et peut s'afficher en grille. Immobile si l'utilisateur a réduit les animations.

const INTERVALLE_MS = 3200;

function initialiser(zone: HTMLElement): void {
  const liste = zone.querySelector<HTMLElement>('[data-defile-liste]');
  const commandes = zone.querySelector<HTMLElement>('[data-defile-commandes]');
  const pause = zone.querySelector<HTMLButtonElement>('[data-defile-pause]');
  const grille = zone.querySelector<HTMLButtonElement>('[data-defile-grille]');
  if (!liste || !commandes || !pause || !grille) return;

  const reduit = window.matchMedia('(prefers-reduced-motion: reduce)');
  let marche = !reduit.matches;
  let survole = false;
  let aLecran = false;

  function basculer(actif: boolean): void {
    marche = actif;
    pause!.dataset.etat = actif ? 'marche' : 'pause';
    pause!.setAttribute('aria-label', actif ? 'Mettre le défilement en pause' : 'Relancer le défilement');
  }

  function avancer(sens: 1 | -1): void {
    const visibles = Array.from(liste!.children).filter((element) => !(element as HTMLElement).hidden) as HTMLElement[];
    if (visibles.length < 2) return;
    const pas = visibles[1].offsetLeft - visibles[0].offsetLeft;
    const fin = liste!.scrollWidth - liste!.clientWidth;
    if (fin <= 4) return;
    let cible = liste!.scrollLeft + sens * pas;
    if (sens === 1 && liste!.scrollLeft >= fin - 4) cible = 0;
    if (sens === -1 && liste!.scrollLeft <= 4) cible = fin;
    liste!.scrollTo({ left: cible, behavior: reduit.matches ? 'auto' : 'smooth' });
  }

  window.setInterval(() => {
    const occupe = survole || !aLecran || document.hidden || document.querySelector('dialog[open]') !== null;
    if (marche && !occupe && !zone.classList.contains('defile--grille')) avancer(1);
  }, INTERVALLE_MS);

  new IntersectionObserver(([entree]) => {
    aLecran = entree.isIntersecting;
  }, { threshold: 0.4 }).observe(liste);

  liste.addEventListener('pointerenter', () => (survole = true));
  liste.addEventListener('pointerleave', () => (survole = false));
  liste.addEventListener('focusin', () => (survole = true));
  liste.addEventListener('focusout', () => (survole = false));
  // Un glissement du doigt ou un clic sur une flèche rend la main au visiteur
  liste.addEventListener('touchstart', () => basculer(false), { passive: true });
  zone.querySelector('[data-defile-precedent]')?.addEventListener('click', () => {
    basculer(false);
    avancer(-1);
  });
  zone.querySelector('[data-defile-suivant]')?.addEventListener('click', () => {
    basculer(false);
    avancer(1);
  });
  pause.addEventListener('click', () => basculer(!marche));
  grille.addEventListener('click', () => {
    const active = zone.classList.toggle('defile--grille');
    grille.setAttribute('aria-pressed', String(active));
    grille.textContent = active ? 'Revenir au défilé' : 'Tout afficher';
  });
  // Changer de famille ramène au premier produit
  zone.querySelector('[data-filtre]')?.addEventListener('click', () => liste.scrollTo({ left: 0 }));

  basculer(marche);
  commandes.hidden = false;
}

document.querySelectorAll<HTMLElement>('[data-defile]').forEach(initialiser);

export {};
