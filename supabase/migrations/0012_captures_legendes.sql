-- MADAL GROUP — une description par capture d'écran sur les fiches des solutions.
-- Même ordre que « captures ». Chaque ligne : « Titre : ce que montre l'écran ».
-- Droits : ceux de la table « solutions » (0002 et 0003) s'appliquent à la nouvelle colonne.

alter table solutions add column captures_legendes text[] not null default '{}';
