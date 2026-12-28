# Demande d'approbation de l'application de gestion (à envoyer par Lat, rien n'a été envoyé)

Sans cet accord, Google peut bloquer l'installation par QR (« App blocked to protect your device »).

| Champ | Valeur |
|---|---|
| Nom | SeNote |
| Package | `com.senote.tablet` |
| Certificat de signature, SHA-256 | `F4:B0:F9:0A:99:B9:D7:3C:1C:10:35:D6:98:99:A3:32:29:DE:77:52:E6:23:FA:17:1F:3A:E3:A1:CF:79:71:70` |
| La même, pour le QR (base64url) | `9LD5Cpm51zwcEDXWmJmjMined1LmI_oXHzrjoc95cXA` |
| Version | 2.29 (130) |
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

## Avant d'envoyer

1. Essayer l'installation par QR sur une vraie tablette du modèle vendu.
2. Vérifier que l'empreinte ci-dessus est celle de l'APK en ligne : `apksigner verify --print-certs SeNote-tablet.apk`.
