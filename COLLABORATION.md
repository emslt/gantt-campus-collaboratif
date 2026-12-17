# Project Campus 1.8.4 expérimental — reprise des sessions
17 décembre 2026

## Installation
Déployer tous les fichiers ensemble dans le dépôt/sous-dossier expérimental GitHub Pages, sans remplacer la version individuelle stable. Aucun changement de Maia Relay 0.4 n'est prévu. Même transport WebSocket et chiffrement de messages AES-GCM. Utiliser HTTPS. Vérifier la version 1.8.4 dans l'en-tête (actualiser avec Ctrl + F5 si nécessaire).

## Utilisation
1. Ouvrir la version complète et importer Festival-ESIX.json avec **Ouvrir JSON**.
2. L'hôte clique sur **Partager le projet**, puis **Copier l'invitation** ; le participant ouvre le lien. L'hôte seul peut inviter.
3. **Travailler hors connexion** suspend le réseau, pas le projet. Les modifications restent dans le brouillon local. **Se reconnecter** reprend exactement cette session.
4. **Enregistrer JSON** télécharge une sauvegarde qui conserve le projet, le rôle, l'identité, le lien de session, les modifications en attente, les conflits et l'historique individuel. Chaque personne conserve son propre fichier, sans l'échanger : le fichier contient la clé d'accès.
5. Pour reprendre après fermeture : ouvrir l'application, puis son propre JSON. La session s'ouvre hors connexion, avec **Se reconnecter**. Le participant peut revenir avant l'hôte ; le fichier de l'hôte reste la base de référence. Les modifications non conflictuelles sont fusionnées. Le brouillon local est aussi récupérable avec **Reprendre un brouillon local**.
6. Si un conflit est détecté : **Résoudre les conflits** affiche la valeur d'origine, la valeur partagée actuelle et votre proposition. Choisir la valeur partagée ou sa proposition pour chaque champ. La valeur partagée est revérifiée au moment de la validation. Le conflit reste dans la sauvegarde jusqu'à la validation ou au choix explicite de la valeur partagée.
7. Le brouillon est enregistré dans le navigateur à chaque changement. Le JSON reste indispensable pour accéder à la session depuis un autre navigateur/appareil ou si le stockage local est effacé. Dans Options, un navigateur compatible permet en plus l'enregistrement automatique dans un fichier toutes les deux minutes. Il faut choisir ce fichier à nouveau après fermeture.
8. **Exporter une copie indépendante** crée un JSON individuel sans déconnecter. **Quitter définitivement le partage** télécharge d'abord une sauvegarde collaborative et passe en individuel.

## Tests de recette à faire sur deux appareils
- Double fermeture : suspendre les deux appareils, modifier deux tâches distinctes, enregistrer les deux fichiers, fermer, rouvrir chacun son fichier. Reconnecter le participant puis l'hôte. Les deux changements doivent apparaître chez les deux personnes.
- Même tâche / champs différents : modifier son nom hors ligne chez l'un, sa durée chez l'autre. Reconnecter ; les deux valeurs doivent être conservées.
- Même champ : hors ligne, modifier le même nom côté participant et côté hôte. Reconnecter ; le participant voit un conflit. Comparer les trois valeurs, choisir sa proposition, vérifier chez l'hôte. Refaire en choisissant la valeur partagée.
- Annuler puis rétablir sa propre modification. Vérifier que les autres données du projet sont intactes.
- Vérifier les boutons réservés à l'hôte, le téléchargement JSON, le brouillon local et l'export individuel sans déconnexion.

## Limites
- Ne pas mélanger clients 1.8.3 et 1.8.4 dans une session de test. Les anciennes sauvegardes 1.8.3 sont lisibles mais les anciennes transactions peuvent être atomiques par tâche.
- Modifications de champs d'une tâche fusionnées indépendamment ; collections/modifications de structure (création, suppression, réordonnancement, autres modules) encore atomiques par bloc. En cas de conflit, un choix portant sur la structure complète peut remplacer tout ce bloc : vérifier avant de valider.
- Une sauvegarde de l'hôte plus ancienne que la dernière version connue d'un participant n'est pas acceptée automatiquement. L'hôte doit reprendre son fichier ou brouillon le plus récent ; pas de transfert automatique de la responsabilité d'hôte.
- Projet de taille maximale approximative 150 ko, transaction limitée à 500 changements et message limité à environ 240 ko après chiffrement/encodage.
- Le stockage local est un secours, pas une garantie : il peut être effacé ou saturé. Garder des sauvegardes JSON séparées. Ne pas partager les fichiers collaboratifs ni les invitations avec des personnes non autorisées. Aucun audit de sécurité ; ne pas utiliser de données sensibles.
- Test automatisé : plusieurs instances du code JavaScript réel et WebCrypto, DOM et relais simulés. Reprise, fusion, conflits et historique validés dans cette simulation. Les interactions graphiques, le navigateur réel, le réseau Render et les autres modules doivent encore être vérifiés. Version expérimentale uniquement.

Le test de protocole reproductible est fourni dans tests/protocol.cjs (Node.js 18+, lancer depuis le dossier extrait : `node tests/protocol.cjs`). Il n'est pas nécessaire de le publier sur GitHub Pages.
