# Tablettes d'école SeNote

## Mise en service d'une tablette neuve

1. Dans JokooNote, **Administration → Tablettes → Nouveau lot** : le QR s'affiche. C'est la seule chose à donner au fournisseur.
2. Sur la tablette neuve, à l'écran « Bienvenue », toucher six fois au même endroit, puis scanner le QR.
3. SeNote s'installe seule et gère la tablette. L'élève se connecte avec Google, autorise Drive, entre le code de sa classe, et l'enseignant accepte.
4. Le premier compte Google connecté reçoit le Premium à vie. Il le garde sur tous ses appareils.

**À faire avant** : Google bloque l'installation par QR d'une application de gestion qu'il n'a pas approuvée
(« App blocked to protect your device »). Sa demande d'approbation a besoin du nom `com.senote.tablet`, de l'empreinte
du certificat, de l'APK et d'une description. Toujours essayer le QR sur une seule tablette avant un lot.

Par câble USB, sans attendre Google (tablette neuve ou remise à zéro, aucun compte ajouté, débogage USB activé) :

```bash
./scripts/setup-tablet.sh SeNote-tablet.apk CODE_DU_LOT
```

`CODE_DU_LOT` est facultatif : sans lui, pas de Premium automatique (il s'offre aussi par adresse dans **Administration → Tablettes**).

## Pendant les cours

L'école met l'horaire de chaque classe dans JokooNote, **Emploi du temps**. Du premier au dernier cours, pauses comprises :
SeNote seulement ; accueil, applications récentes, notifications et réglages fermés. Le Wi-Fi se règle dans SeNote.
Après le dernier cours, et les **jours sans cours**, la tablette est libre.

Toujours interdits, même hors des cours : changer l'heure, mode sans échec, remise à zéro depuis les réglages, ajouter un
utilisateur, installer hors du Play Store, débogage USB.

## Libérer une tablette

| Cas | Quoi faire |
|-----|------------|
| Cours annulés, urgence | JokooNote → Emploi du temps → Jours sans cours → **Libérer les tablettes aujourd'hui** |
| Tablette sans Internet | La connecter au Wi-Fi depuis SeNote (heure affichée en haut) : elle relit l'horaire |
| Elle change d'élève | JokooNote → Administration → Tablettes → Détails → **Libérer** |
| Vraiment bloquée | Remise à zéro par les boutons de la tablette. Les cahiers envoyés sur Drive reviennent à la connexion |

## Limites connues

- La remise à zéro par les boutons ne peut pas être empêchée par une application.
- Au démarrage pendant les cours, quelques secondes passent avant le blocage.
- Un horaire que la tablette n'a pas pu confirmer depuis 60 jours ne bloque plus.
- La synchronisation en arrière-plan marche tant qu'Android garde SeNote en mémoire ; sinon elle reprend à l'ouverture.
