# Conserver le PDF d'origine à l'import

Status: done

Voir `spec.md`, section 2.

**Critères** :
- un PDF de la Bibliothèque, d'une Communication ou importé depuis un fichier garde son original, et ses pages le référencent ;
- quand la place manque, l'import se fait quand même et le message s'affiche ;
- le ménage ne supprime rien qui soit encore référencé.

**Fait (2026-12-15)** :
- **Stockage** : nouvelle table `sources` dans le magasin IndexedDB `senote-page-images` (version 2).
- **Références** : chaque page importée garde `pdfSource: { id, page }`.
- **Importations concernées** : Bibliothèque, fichier PDF et Communications (un original par pièce jointe PDF).
- **Place insuffisante** : l'import se fait sans l'original, et l'élève voit le message « Ce document sera exporté en image (moins net) : la tablette manque de place. ».
- **Ménage** : il supprime les originaux qui ne sont plus référencés (corbeille et copie de secours comprises).
- **Vérifié dans Chrome** : original de la Bibliothèque (101 746 octets, comme au catalogue) ; original d'un fichier de 22 pages ; place insuffisante (cahier créé, sans original, message affiché) ; ménage (original inutilisé supprimé, l'autre gardé).
- **Non vérifié de bout en bout** : l'import d'une Communication, faute de serveur JokkoNote en local. Ce chemin utilise le même code que les deux autres.
