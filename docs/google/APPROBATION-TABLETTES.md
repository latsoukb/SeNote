# Demande d'approbation de l'application de gestion (à envoyer par Lat, rien n'a été envoyé)

Sans cet accord, Google peut bloquer l'installation par QR (« App blocked to protect your device »).

| Champ | Valeur |
|---|---|
| Nom | SeNote |
| Package | `com.senote.tablet` |
| Certificat de signature, SHA-256 | `F4:B0:F9:0A:99:B9:D7:3C:1C:10:35:D6:98:99:A3:32:29:DE:77:52:E6:23:FA:17:1F:3A:E3:A1:CF:79:71:70` |
| La même, pour le QR (base64url) | `9LD5Cpm51zwcEDXWmJmjMined1LmI_oXHzrjoc95cXA` |
| Version | 2.30 (131) |
| APK | https://latsoukb.github.io/SeNote/SeNote-tablet.apk |
| Confidentialité | https://senote-20v.pages.dev/confidentialite.html |
| Conditions | https://senote-20v.pages.dev/conditions.html |

L'ancienne empreinte `08bce9a6…df46d` (2.28 et avant) est compromise : ne plus la donner.

## Description à coller

SeNote is a handwriting notebook app for schools in Senegal. SeNote tablets are sold to schools and set up from factory reset with
a QR code. SeNote is the device owner. During school hours, set by the school, the tablet runs only SeNote (lock task mode). After
school and on holidays the tablet is unlocked. Device owner is used for: lock task mode during lessons, automatic time, blocking
unknown sources and factory reset from settings, factory reset protection, and key and serial number attestation to recognise genuine
SeNote tablets. SeNote does not read messages, contacts, location, or the list of installed apps. Schools and SeNote support can
release a tablet at any time, and every release is logged.

## Liste finale, dans l'ordre (Lat)

Déjà vérifié, sans vraie tablette : lot d'une tablette, un QR, conditions Premium, page Réglages → Tablette, pages publiques en ligne.

- [ ] 2.30 en ligne : JokooNote → Administration → Tablettes → **Nouveau lot**, quantité **1**, modèle et numéros laissés vides.
- [ ] Tablette neuve du modèle vendu, certifiée Google (Play Store → Réglages → À propos → « Appareil certifié »).
- [ ] Installation par QR. Si Android affiche « App blocked to protect your device », photographier l'écran : c'est la raison de la demande.
      Continuer alors les essais par câble (`docs/KIOSK-TABLETTE.md`).
- [ ] Réglages → Tablette affiche « Premium à vie sur cette tablette SeNote seulement ».
- [ ] Le même compte sur un iPad ou sur le site garde son offre de base.
- [ ] Le même QR sur une deuxième tablette est refusé.
- [ ] Remise à zéro par les boutons : Android demande un compte ; celui de secours, dédié à SeNote, l'ouvre ; un autre est refusé.
- [ ] Empreinte de l'APK en ligne égale à celle du tableau : `apksigner verify --print-certs SeNote-tablet.apk`.
- [ ] Tableau à jour : version, nom exact du modèle, nombre de tablettes prévues, nom et adresse de contact de l'entreprise.
- [ ] Copier la description, joindre captures (blocage pendant les cours, page Tablette, conditions), envoyer.
- [ ] Noter la date d'envoi et la réponse ici. Tant que Google n'a pas accepté : pas de lot de plus d'une tablette.
