---
title: Confidentialité
description: Ce qu’Onnich envoie sur le réseau, à qui, et quand.
---

# Confidentialité

- Vos designs, noms de fichiers, noms de calques, textes, prompts et clés restent sur votre appareil, sauf si vous les enregistrez sur un serveur, les partagez ou les synchronisez vous-même.
- Onnich n’envoie ni statistiques d’utilisation, ni ping quotidien, ni rapports d’erreur, ni retours.
- L’app communique avec le serveur d’équipe auquel vous vous connectez, avec les personnes avec qui vous modifiez un fichier et, dans l’app de bureau, avec GitHub pour rechercher des mises à jour. Tout le reste n’a lieu que lorsque vous utilisez la fonctionnalité qui en a besoin ; elles sont listées ci-dessous.

## Aucune télémétrie

Les builds d’Onnich n’envoient rien sur la façon dont vous utilisez l’app. Le code qui pourrait envoyer un ping, des événements d’utilisation ou des rapports est désactivé à la compilation, quelle que soit la configuration du build ([`src/app/telemetry/config.ts`](https://github.com/MHASK/forevector/blob/main/src/app/telemetry/config.ts)).

**Aide → Signaler un problème…** ouvre dans votre navigateur un nouveau ticket sur GitHub, avec la version et la plateforme de l’app déjà renseignées. Rien n’est envoyé tant que vous ne le soumettez pas vous-même.

## Votre serveur d’équipe

Lorsque vous vous connectez à un serveur d’équipe, l’app communique avec ce serveur : pour vous connecter, lister vos projets et vos fichiers, y enregistrer et ouvrir des fichiers, et relier les personnes qui modifient un même fichier. Les fichiers que vous y enregistrez sont envoyés vers le stockage que ce serveur indique. Ce que le serveur conserve dépend de qui l’administre.

## Modifier à plusieurs

Dans une salle en direct, les modifications passent directement entre les personnes présentes. La salle trouve ses participants par votre serveur d’équipe, ou par un serveur de signalisation que vous indiquez dans **Paramètres → Général** ; lorsqu’une connexion directe n’est pas possible, un relais TURN fourni au même endroit transporte le trafic. Les brokers de signalisation et relais publics ne sont utilisés que si vous les activez à cet endroit. Si rien de tout cela n’est configuré, la salle ne se connecte pas.

## Mises à jour

L’app de bureau recherche une version plus récente peu après son ouverture, et lorsque vous choisissez **Aide → Rechercher des mises à jour…**. Elle lit le `latest.json` de la dernière version dans le dépôt d’Onnich sur GitHub, et y télécharge la mise à jour si vous l’installez. Désactivez la recherche au lancement dans **Paramètres → Général**.

## Fonctionnalités qui utilisent le réseau

Elles ne se connectent que lorsque vous les utilisez, et uniquement au service indiqué.

| Fonctionnalité | Où elle se connecte |
| --- | --- |
| Polices | Google Fonts et Fontsource, ainsi que Bunny Fonts et Fontshare une fois activés, pour une police qu’un document utilise et qui n’est pas installée, et dans l’app web pour la liste des familles proposées ; désactivez-les dans **Paramètres → Polices** |
| Chat IA et outils d’image | Le fournisseur que vous configurez, avec votre propre clé, ou le service d’IA indiqué par votre serveur d’équipe ; la liste des modèles et leurs limites viennent de models.dev |
| Icônes | L’API Iconify, lorsque vous ou un agent IA recherchez ou insérez des icônes, ainsi que jsDelivr et Google Fonts pour Material Symbols |
| Icônes dans le HTML importé | jsDelivr, pour un index d’icônes, et l’API Iconify, pour les icônes candidates auxquelles un SVG en ligne est comparé, par nom (le SVG n’est jamais envoyé), lorsque vous importez ou collez du HTML ; désactivez-le dans **Paramètres → Éditeur**, ou passez `--no-icon-names` à `onnich import` |
| Ouvrir depuis une URL | L’adresse que vous ouvrez, ainsi que les feuilles de style, polices et images liées par sa page, récupérées depuis votre appareil |
| Photos libres de droits | Unsplash ou Pexels, avec votre propre clé, lorsque vous y faites une recherche ou placez l’une de leurs photos |
| Stockage cloud | Le fournisseur de stockage que vous configurez |

Onnich est open source : chacun de ces points peut être vérifié dans [son dépôt](https://github.com/MHASK/forevector).
