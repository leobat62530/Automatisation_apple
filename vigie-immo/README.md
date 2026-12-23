# Vigie Immo

Une extension de navigateur pour acheter avec la mémoire que les portails n'affichent pas : prix successifs, vraie durée de mise en vente, écart avec les ventes réellement signées.

Inspirée de l'usage de Castorus. Aucun code, aucune donnée et aucun élément graphique n'en proviennent.

## Ce que ça fait

| Question d'acheteur | Réponse |
|---|---|
| A-t-il déjà baissé ? | Courbe et tableau de tous les prix observés, prix barré du portail compris |
| Depuis quand est-il en vente ? | Date de publication si le portail la donne, sinon « au moins X jours » |
| Est-ce une annonce repostée ? | Les annonces ressemblantes sont rapprochées, l'ancienneté et le prix de départ sont ceux de la première |
| Est-il ailleurs, moins cher ? | Un même bien vu sur plusieurs portails devient une seule fiche |
| Est-ce le prix du marché ? | Médiane et fourchette des ventes signées comparables (DVF), par commune ou autour d'une rue |
| L'annonce a-t-elle changé ? | Surface, terrain, pièces, DPE, titre et description sont comparés à chaque passage |
| Puis-je négocier ? | Un score dont chaque point est expliqué, et les arguments à copier |

## Installer (Chrome, Edge, Brave)

1. Télécharger ce dossier et le décompresser.
2. Ouvrir `chrome://extensions`, activer le **mode développeur**.
3. **Charger l'extension non empaquetée**, choisir le dossier `vigie-immo`.

Firefox 128 ou plus récent : `about:debugging`, Ce Firefox, **Charger un module temporaire**, choisir `manifest.json`. Il faut le recharger à chaque démarrage, et autoriser les sites dans les permissions du module. Non testé sur Firefox.

## Utiliser

- **Navigue normalement.** Sur une liste, chaque annonce reçoit une étiquette (baisse, ancienneté). Sur une fiche, un panneau résume tout.
- **Ma tournée** : enregistre tes pages de résultats, puis ouvre-les toutes d'un clic. C'est ce qui fait vivre l'historique.
- **Site non reconnu** (agence, notaire) : icône de l'extension, vérifier les champs, *Suivre ce bien*. Il faut y revenir à la main.

**Figaro Immobilier** a été vérifié sur de vraies pages : prix, ancien prix, date de première publication, DPE, terrain et code postal. Les autres portails sont prévus mais restent à confirmer.

Portails lus automatiquement : leboncoin, SeLoger, Bien'ici, Logic-Immo, PAP, Figaro Immobilier, Ouest-France Immo, ParuVendu, Century 21.

## À savoir

- **L'historique commence à ta première visite.** Castorus s'appuie sur des années de visites de sa communauté ; ici la base est la tienne. L'export et l'import réunissent les historiques de plusieurs personnes.
- **Pas d'aspiration des portails.** L'extension lit les pages que tu ouvres, sans robot ni serveur. L'extraction massive des annonces a déjà été condamnée (affaire leboncoin contre Entreparticuliers).
- **Les ventes DVF ont plusieurs mois de retard**, ignorent l'état du bien, et ne couvrent ni la Moselle, ni l'Alsace, ni Mayotte.
- **Le rapprochement d'annonces est une probabilité.** Le bouton « Pas le même » sépare deux biens.
- **Une annonce disparue** peut être vendue ou retirée : rien ne permet de le savoir.

## Vie privée

Tout reste dans le navigateur. Ne sortent que : le code postal ou la ville (geo.api.gouv.fr), le code de la commune (files.data.gouv.fr, qui redirige vers son hébergement OVH) et l'adresse que tu saisis pour comparer au quartier (data.geopf.fr). Le nom du vendeur n'est pas enregistré.

## Développer

```
npm install
npm test                 # moteur : lecture, historique, rapprochement, marché
node tests/e2e.js        # extension installée dans Chromium, portails simulés (Playwright requis)
```

`src/core/` ne dépend pas du navigateur. Pour ajouter un portail : une ligne dans `src/core/sites.js`, un domaine dans `manifest.json`. Ouvrir `src/app.html` directement affiche la démonstration.
