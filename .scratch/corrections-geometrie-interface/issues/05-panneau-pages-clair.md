# Panneau des pages en mode clair : il flotte comme en sombre

Status: done

**Avant** : en clair, le panneau (`material-panel`, luminosité 97 %) se confondait avec le fond de l'écran (96 %), avec une ombre faible. En sombre, il est nettement plus clair que le fond, d'où l'effet flottant.

**Maintenant** : classe `pages-panel`, en mode clair seulement (`index.css`) : fond gris léger (93 %), bordure de 1 px (78 %), ombre portée marquée. Le mode sombre, les menus et les autres feuilles ne changent pas. Réglage « Effets de transparence » désactivé : même gris, opaque.

**Vérifié** : captures clair/sombre, paysage/portrait, avant (`shots/5-avant`) et après.
