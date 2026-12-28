# Premium à vie lié à la tablette, enseignants acceptés par l'école, nouvelle clé de signature

Statut : accepté (décision de Lat, décembre 2026)

## Contexte

Le Premium à vie allait au premier compte Google connecté : il suivait ce compte partout, et une photo du QR suffisait pour le
prendre. Un enseignant pouvait relier sa classe à n'importe quelle école. La clé de signature et son mot de passe étaient dans le dépôt public.

## Décision

- Le Premium à vie appartient à une tablette SeNote. Une clé P-384 créée dans sa puce, certifiée par Google, le prouve au serveur
  (`functions/tablet`) à l'activation puis à chaque ouverture. Aucun compte n'y est mêlé, aucun droit n'est écrit côté web.
- Un QR = un droit = une tablette. Le numéro de série attesté, quand le modèle sait le faire, reconnaît la tablette après une remise à zéro.
- Lat remplace, arrête, rétablit ou libère une tablette ; tout est au journal.
- L'école accepte chaque enseignant. Refusé, retiré ou détaché, il ne revient que par elle.
- Aucun blocage sans issue : 14 heures au plus par jour, 24 heures au plus si l'heure est douteuse, libération par l'école ou par Lat.
- Nouvelle clé de signature P-384, seulement dans les secrets GitHub. Pas de rotation avec l'ancienne : elle resterait acceptée.

## Conséquences

- Une tablette sans attestation de Google (puce non certifiée, système modifié) n'active rien. Essayer le modèle avant de commander.
- Les installations d'avant 2.29 ne se mettent pas à jour : il faut les réinstaller. Leur canal est figé à la 2.28.
- GitHub ne rend jamais un secret : si le dépôt ou ses secrets sont supprimés, plus aucune mise à jour n'est possible sans réinstaller.
- L'ancienne clé reste dans l'historique Git et les anciennes versions : elle est considérée comme publique.
