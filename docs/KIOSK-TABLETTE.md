# Tablettes d'école SeNote

## Mise en service d'une tablette neuve

1. Dans JokooNote, **Administration → Tablettes → Nouveau lot**, puis **Imprimer les QR** : un QR différent par tablette.
2. Sur la tablette neuve, à l'écran « Bienvenue », toucher six fois au même endroit, puis scanner un QR qui n'a pas servi.
3. SeNote s'installe seule et gère la tablette. Garder le Wi-Fi une minute : « Premium à vie sur cette tablette SeNote seulement » s'affiche.
4. L'élève se connecte avec Google, autorise Drive, entre le code de sa classe, et l'enseignant accepte.

Modèle et numéros de série sont facultatifs à la création du lot. S'ils sont remplis, toute autre tablette est refusée. Commencer par
un lot d'une seule tablette : certains modèles ne savent pas prouver leur numéro de série, et ceux sans certification Google n'activent rien.

**À faire avant** : Google bloque l'installation par QR d'une application de gestion qu'il n'a pas approuvée
(« App blocked to protect your device »). Sa demande d'approbation a besoin du nom `com.senote.tablet`, de l'empreinte
du certificat, de l'APK et d'une description. Toujours essayer le QR sur une seule tablette avant un lot.

Par câble USB, sans attendre Google (tablette neuve ou remise à zéro, aucun compte ajouté, débogage USB activé) :

```bash
./scripts/setup-tablet.sh SeNote-tablet.apk CODE_DE_LA_TABLETTE
```

`CODE_DE_LA_TABLETTE` (64 caractères, dans son QR) est facultatif : sans lui, pas de Premium.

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
| L'école ne répond pas | JokooNote → Administration → Écoles → **Libérer ses tablettes aujourd'hui**, avec un motif |
| Une seule tablette bloquée à tort | JokooNote → Administration → Tablettes → la tablette → **Libérer en urgence**, 24 heures à 30 jours |
| Casse, garantie | La tablette → **Remplacer** : un QR neuf, l'ancienne perd son Premium |
| Vol | La tablette → **Arrêter son Premium** ; « Rétablir » si elle est retrouvée |
| Elle change d'élève, revente | Rien à faire pour le Premium : il reste sur la tablette |
| Android demande un compte après une remise à zéro | Se connecter avec le compte de secours dédié à SeNote (jamais un compte personnel), puis scanner le QR d'origine |
| Vraiment bloquée | Remise à zéro par les boutons de la tablette. Les cahiers envoyés sur Drive reviennent à la connexion |

## Limites connues

- La remise à zéro par les boutons ne peut pas être empêchée par une application. Sur Android 11 et plus, avec les services Google, la
  tablette remise à zéro ainsi demande ensuite le compte Google de secours, un seul, désigné par `set_rescue_admin`. À essayer sur le vrai modèle.
- Perdre ce compte rendrait inutilisables les tablettes remises à zéro par les boutons : codes de secours imprimés, gardés hors ligne.
  Changer de compte de secours n'atteint une tablette qu'à sa prochaine connexion : garder l'ancien compte jusque-là.
- Sans Internet, le Premium reste actif 60 jours. Une libération en urgence arrive à la première connexion.
- Une heure douteuse bloque 24 heures au plus, tablette allumée.
- Au démarrage pendant les cours, quelques secondes passent avant le blocage.
- Un horaire que la tablette n'a pas pu confirmer depuis 60 jours ne bloque plus.
- La synchronisation en arrière-plan marche tant qu'Android garde SeNote en mémoire ; sinon elle reprend à l'ouverture.
