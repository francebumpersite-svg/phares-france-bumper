# Appli Phares France Bumper — règles pour les changements

## Nouveautés pour Moussa (obligatoire)

Le patron veut que Moussa (rôle `chine`) reçoive une notification **à chaque changement de l'appli qu'il peut utiliser**, avec une explication automatique de comment s'en servir.

Donc : chaque fois qu'un changement touche un écran que Moussa voit (Commande phare, Listes envoyées, Dropshipping, Base Chine, Base 2, Non compatibles, Retours client, Commande 2, Acomptes, Transport, Liste Smain, Commande pare-chocs, Homologation…), ajoute dans le même commit une migration qui insère une ligne dans `public.nouveautes` :

```sql
insert into public.nouveautes (titre, texte, onglet) values (
  '🏷️ Titre court',
  E'Où aller (onglet › bouton).\n\n1. Étape simple…\n2. …',
  'commande' -- id de l'onglet à ouvrir (ou 'photos' pour Dropshipping › Photos à prendre), ou null
);
```

- Français simple, tutoiement, étapes numérotées, noms exacts des boutons entre « ».
- Ne jamais citer de fournisseur ni de lien fournisseur (Moussa ne doit pas les voir).
- `roles` vaut `{chine}` par défaut ; ajoute d'autres rôles seulement si le changement les concerne.
- La tâche planifiée `nouveautes` (toutes les 5 min) envoie la notification une seule fois ; l'appli affiche la fenêtre « 🆕 Nouveau dans l'appli » tant que ce n'est pas lu.
