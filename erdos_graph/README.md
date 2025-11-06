# Erdos Graph

Application web interactive pour saisir des relations entre personnes et visualiser leur nombre d'Erdős. Le rendu graphique est assuré côté client par Sigma.js/Graphology et les données sont stockées dans une base MariaDB via un serveur Node.js.

## Prérequis

- Node.js 18+ (ou version compatible ES modules)
- MariaDB 10.5+ (ou MySQL compatible)

## Utilisation avec Docker Compose

Si tu préfères une stack prête à l’emploi, un `docker-compose.yml` est fourni. Il lance MariaDB et le serveur Node.js ensemble.

```bash
docker compose up --build
```

Ensuite, ouvre `http://localhost:3000`. Les identifiants par défaut utilisés dans le conteneur sont :

- Base : `erdos_graph`
- Utilisateur : `erdos`
- Mot de passe : `erdos`

Les données MariaDB sont persistées dans le volume nommé `db-data`. Pour modifier la configuration (ports, mots de passe…), adapte les variables d’environnement dans `docker-compose.yml`.

## Installation

1. Crée la base de données si nécessaire :
   ```sql
   CREATE DATABASE erdos_graph CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```
2. Installe les dépendances Node.js :
   ```bash
   npm install
   ```
3. Configure les variables d'environnement pour la connexion MariaDB si tu n'utilises pas les valeurs par défaut :
   - `DB_HOST` (défaut : `localhost`)
   - `DB_PORT` (défaut : `3306`)
   - `DB_USER` (défaut : `root`)
   - `DB_PASSWORD` (défaut : chaîne vide)
   - `DB_NAME` (défaut : `erdos_graph`)

## Démarrage

Lance le serveur HTTP :

```bash
npm start
```

Au premier démarrage, le serveur crée automatiquement les tables `people` et `friendships` et s’assure que Paul Erdős est présent.

Ouvre ensuite `http://localhost:3000` dans ton navigateur. Toutes les interactions (ajout de personnes, de liens) appellent les routes REST du serveur qui sérialisent les données en base puis rafraîchissent la visualisation.

## Développement

Pour activer le mode développement (affiche les logs de Node.js) :

```bash
npm run dev
```

Le front-end est servi en statique depuis `index.html`, `style.css` et `app.js`. Toute modification est prise en compte au rafraîchissement du navigateur.
