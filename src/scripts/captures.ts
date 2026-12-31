// Fiches des solutions : ouvre les captures d'écran en grand, avec leur titre, sans quitter la page.
document.querySelectorAll<HTMLElement>('[data-captures]').forEach((section) => {
  const loupe = section.querySelector<HTMLDialogElement>('[data-loupe]')!;
  const image = loupe.querySelector<HTMLImageElement>('[data-loupe-image]')!;
  const zone = loupe.querySelector<HTMLElement>('[data-loupe-zone]')!;
  const liens = Array.from(section.querySelectorAll<HTMLAnchorElement>('[data-capture]'));
  let courant = 0;

  function montrer(index: number): void {
    courant = (index + liens.length) % liens.length;
    const lien = liens[courant];
    image.removeAttribute('src'); // l'écran précédent ne reste pas affiché pendant le chargement
    image.alt = lien.querySelector('img')?.alt ?? '';
    image.src = lien.href;
    zone.scrollTo(0, 0);
    loupe.querySelector('[data-loupe-titre]')!.textContent =
      lien.parentElement?.querySelector('.ecran__titre')?.textContent ?? '';
    loupe.querySelector('[data-loupe-compte]')!.textContent = `${courant + 1} / ${liens.length}`;
  }

  liens.forEach((lien, index) => {
    lien.addEventListener('click', (evenement) => {
      if (evenement.ctrlKey || evenement.metaKey || evenement.shiftKey) return;
      evenement.preventDefault();
      montrer(index);
      loupe.showModal();
    });
  });

  loupe.querySelectorAll<HTMLButtonElement>('[data-loupe-pas]').forEach((bouton) => {
    bouton.hidden = liens.length < 2;
    bouton.addEventListener('click', () => montrer(courant + Number(bouton.dataset.loupePas)));
  });
  loupe.addEventListener('keydown', (evenement) => {
    if (evenement.key === 'ArrowRight') montrer(courant + 1);
    if (evenement.key === 'ArrowLeft') montrer(courant - 1);
  });
  loupe.querySelector('[data-loupe-fermer]')!.addEventListener('click', () => loupe.close());
  loupe.addEventListener('close', () => liens[courant].focus());
});
