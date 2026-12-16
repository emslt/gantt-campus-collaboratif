// Une ligne par vue. L'ordre des lignes détermine l'ordre du menu.
// Chaque liste est indépendante.
// « settings » donne accès au calendrier et à l'équipe.
window.vuesCampus = [
 {id:"charte", nom:"Version Charte seule", objectif:"Définir les objectifs et les critères de réussite.", onglets:["charter"]},
 {id:"gantt", nom:"Version Charte – Gantt", objectif:"Planifier les tâches, les jalons et les dépendances.", onglets:["charter", "planning", "settings"]},
 {id:"kanban", nom:"Version Charte – Gantt – Kanban", objectif:"Suivre le travail en cours et les blocages.", onglets:["charter", "planning", "kanban", "settings"]},
 {id:"risques", nom:"Version Charte – Gantt – Kanban – Risques", objectif:"Évaluer les risques et planifier les réponses.", onglets:["charter", "planning", "kanban", "risks", "settings"]},
 {id:"depenses", nom:"Version Charte – Gantt – Kanban – Risques – Dépenses", objectif:"Suivre les achats, les charges et les coûts.", onglets:["charter", "planning", "kanban", "risks", "resources", "settings"]},
 {id:"tableau", nom:"Version Charte – Gantt – Kanban – Risques – Dépenses – Tableau de bord", objectif:"Comparer les prévisions aux résultats du projet.", onglets:["charter", "planning", "kanban", "risks", "resources", "tracking", "settings"]},
 {id:"reunions", nom:"Version complète avec réunions", objectif:"Consigner les décisions et attribuer les actions.", onglets:["charter", "planning", "kanban", "risks", "resources", "tracking", "meetings", "settings"]},
];
window.nomsCampus={charter:"Charte",planning:"Gantt",kanban:"Kanban",meetings:"Réunions",risks:"Risques",resources:"Ressources et dépenses",tracking:"Tableau de bord",settings:"Paramètres"};