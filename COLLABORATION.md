# Project Campus 1.8.6 expérimental — travailler ensemble
17 décembre 2026

## Installation
Déployer les fichiers ensemble dans le dépôt/sous-dossier expérimental GitHub Pages, sans remplacer la version individuelle stable. Aucun changement de Maia Relay 0.4. Même transport WebSocket et chiffrement de messages AES-GCM. Utiliser HTTPS. Vérifier la version 1.8.6 dans l'en-tête (actualiser avec Ctrl + F5 si nécessaire).

## Utilisation
1. Ouvrir la version complète et importer Festival-ESIX.json avec **Ouvrir un projet**.
2. Le responsable du projet clique sur **Partager le projet**, puis **Copier l'invitation** ; le collaborateur ouvre le lien. Seul le responsable peut inviter.
3. **Travailler hors connexion** suspend le réseau, pas le projet. Les modifications restent dans le brouillon local. **Reprendre le travail collectif** reprend exactement cette session.
4. **Télécharger JSON** télécharge une sauvegarde qui conserve le projet, le rôle, l'identité, le lien de session, les modifications en attente, les conflits et l'historique individuel. Chaque personne conserve son propre fichier, sans l'échanger : le fichier contient la clé d'accès.
5. Pour reprendre après fermeture : ouvrir l'application dans le même profil de navigateur. Le dernier travail collectif ouvert depuis la 1.8.6 est restauré hors connexion, avec **Reprendre le travail collectif**. Pour un autre navigateur, ouvrir son JSON. Le collaborateur peut revenir avant le responsable ; la sauvegarde du responsable reste la base de référence. Les modifications non conflictuelles sont fusionnées. Les anciens brouillons restent accessibles avec **Récupérer mon travail**. Lors de l'ouverture d'un JSON de la même session, les états réels du travail sont comparés ; une différence de date seule ne déclenche pas l'arbitrage.
6. Si un conflit est détecté : **Comparer les modifications** affiche les trois valeurs dans des cartes directement sélectionnables :
   - Valeur initiale (avant votre modification) ;
   - Modification de l'équipe (actuellement partagée) ;
   - Ma modification (votre proposition).
   - **Saisir une nouvelle valeur** permet aussi un compromis pour les intitulés, dates et durées de tâche, ainsi que l'intitulé, la date de début et les heures journalières du projet. Les valeurs sont typées et vérifiées. Sélectionner une valeur pour chaque champ à départager, puis **Appliquer mes choix**. Le choix de la valeur initiale ne rembobine pas tout le projet : il crée une modification ciblée, soumise à la même validation. Si la valeur partagée a évolué pendant la lecture, les choix doivent être revus. **Décider plus tard** conserve le conflit.
7. Le brouillon est enregistré dans le navigateur à chaque changement. Le JSON reste indispensable pour accéder à la session depuis un autre navigateur/appareil ou si le stockage local est effacé. Dans **Plus d'options**, un navigateur compatible permet en plus l'enregistrement automatique dans un fichier toutes les deux minutes. Il faut choisir ce fichier à nouveau après fermeture.
8. **Enregistrer une copie personnelle** crée un JSON individuel sans déconnecter. **Passer en mode individuel** conserve d'abord la sauvegarde locale de la collaboration, puis ouvre une copie indépendante. Télécharger un JSON avant cette action si vous voulez reprendre la collaboration ailleurs.

## Tests de recette à faire sur deux appareils
- Après création du partage, suspendre les deux appareils, modifier deux tâches distinctes, fermer, rouvrir l’application dans les deux navigateurs sans charger de JSON. Reprendre le travail collectif sur les deux appareils. Les deux changements doivent apparaître partout. Refaire en ouvrant les sauvegardes JSON dans d’autres profils de navigateur.
- Modifier le nom et la durée d'une même tâche séparément ; les deux valeurs doivent être conservées.
- Modifier la même durée de tâche hors ligne, par exemple 3 → 4 j chez le collaborateur et 3 → 5 j chez le responsable. Reprendre le travail collectif ; le collaborateur voit un conflit. Choisir la valeur initiale (3 j) et vérifier chez les deux. Refaire en choisissant la valeur partagée, sa propre modification, puis une nouvelle durée libre. Essayer de saisir une durée invalide : le conflit doit rester ouvert.
- Vérifier le bouton Décider plus tard, l'annulation et le rétablissement individuels ; vérifier les autres données du projet.
- Vérifier les boutons réservés au responsable, la récupération du travail, les sauvegardes et la copie personnelle sans déconnexion.

## Limites
- Pour les essais, utiliser la même version sur tous les appareils. Le format de sauvegarde 1.8.4/1.8.5 et le protocole de relais restent inchangés. Les anciennes sauvegardes 1.8.3 sont lisibles mais les anciennes transactions peuvent être atomiques par tâche.
- Modifications de champs d'une tâche fusionnées indépendamment ; collections/modifications de structure (création, suppression, réordonnancement, autres modules) encore atomiques par bloc. En cas de conflit, un choix portant sur la structure complète peut remplacer tout ce bloc : vérifier avant de valider. Aucun champ de saisie libre pour ces structures. Une tâche déjà supprimée ne peut pas être recréée par un changement isolé de champ.
- Une sauvegarde du responsable plus ancienne que la dernière version connue d'un collaborateur n'est pas acceptée automatiquement. Le responsable doit reprendre son fichier ou brouillon le plus récent ; pas de transfert automatique de la responsabilité.
- Projet de taille maximale approximative 150 ko, transaction limitée à 500 changements et message limité à environ 240 ko après chiffrement/encodage.
- Le stockage local est un secours, pas une garantie : il peut être effacé ou saturé. Garder des sauvegardes JSON séparées. Ne pas partager les fichiers collaboratifs ni les invitations avec des personnes non autorisées. Aucun audit de sécurité ; ne pas utiliser de données sensibles.
- Test automatisé : plusieurs instances du code JavaScript réel et WebCrypto, DOM et relais simulés. Reprise, fusion, quatre choix d'arbitrage (dont compromis numérique et texte), rejet des valeurs numériques invalides, arbitrage obsolète et historique validés dans cette simulation. Les interactions graphiques, le navigateur réel et le réseau Render doivent encore être vérifiés. Version expérimentale uniquement.

Le test de protocole reproductible est fourni dans tests/protocol.cjs (Node.js 18+, lancer depuis le dossier extrait : `node tests/protocol.cjs`). Il n'est pas nécessaire de le publier sur GitHub Pages.

- Test 1.8.6 : reprise automatique sur une URL sans invitation après fermeture complète simulée, rôle et modifications non intégrées conservés ; comparaison de deux sauvegardes réellement différentes et absence de fausse alerte due à la date ou à la suspension ; sortie explicite en individuel ; tous les tests de 1.8.5 rejoués. L'interface et les écritures effectives dans les fichiers locaux restent à vérifier dans le navigateur réel. L'écriture du dernier fichier au moment exact de fermer un onglet n'est pas garantie : le brouillon est enregistré dès les changements et le fichier choisi est écrit périodiquement et lors d'une sortie explicite.
