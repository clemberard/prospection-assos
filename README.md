# Prospection associations

Outil interne de l'équipe pour suivre la prospection des associations : qui on a contacté, ce qui s'est dit, où on en est et qui relance quand.
Pensé pour ordinateur **et** téléphone, hébergé sur GitHub Pages, sans serveur.

## Fonctionnalités (V1)

- **Associations** : identité (nom, sigle, n° RNA, SIRET), secteur, taille, ville, coordonnées, outil de gestion actuel, origine du contact, responsable dans l'équipe, notes.
  Recherche sans accents (nom, ville, contact, RNA…), filtres par étape, secteur, responsable et « sans nouvelles depuis N jours », tris. Les filtres restent dans l'URL.
  Alerte de doublon à la saisie (même nom, même RNA ou SIRET).
- **Contacts** par association : rôle, email, téléphone (boutons appeler / écrire), préférence de contact, contact principal.
- **Journal des échanges** : appel, email, RDV, visio, démo, salon, SMS, LinkedIn, courrier. Pour chacun : date, sens (entrant/sortant), auteur, contact, compte rendu, ressenti et liens.
  En notant un échange, on peut changer l'étape et programmer la relance dans la foulée.
- **Pipeline** : À contacter → Contacté → RDV / démo → Essai → Négociation → Client / Perdu (avec motif).
  Kanban avec glisser-déposer sur ordinateur, une étape à la fois sur téléphone. Historique des changements d'étape.
- **Relances** : échéance, personne assignée, raccourcis (+3 j, +1 sem.…). Vue « Aujourd'hui » : mes relances en retard et du jour, la semaine, les associations en cours restées sans nouvelles, les derniers échanges de l'équipe.
- **Équipe** : chaque appareil sait qui l'utilise (« je suis… ») ; les échanges et relances sont signés.
- **RGPD** : opposition au niveau du contact ou de l'association, export des données d'une personne (droit d'accès), suppression (droit à l'effacement).
- **Sauvegarde** : export et import JSON. L'historique Git du fichier de données sert aussi de sauvegarde.

## Fonctionnalités (V2 : coordination de l'équipe)

- **Fil d'activité** : qui a ajouté, contacté, fait avancer, commenté quoi. Badge des nouveautés des collègues depuis ta dernière visite, filtre « Pour moi ».
- **Discussion interne** sur chaque fiche (onglet à côté des échanges), jamais visible de l'association. Mentions `@Prénom` : la personne la retrouve dans « Pour toi » sur l'accueil.
- **Modèles d'emails** partagés (premier contact, relance, après la démo, bienvenue…) avec variables `{{prenom}}`, `{{association}}`, `{{moi}}`…
  Depuis un contact : aperçu prérempli, copie ou ouverture dans la messagerie. L'envoi est noté dans le journal, et l'association passe en « Contacté » si elle était à contacter.
- **Retours produit** : besoins, objections, idées et problèmes, par module de l'ERP, avec importance et statut (à étudier, prévu, fait, écarté).
  Une association peut rejoindre un retour déjà noté (« Ils demandent aussi… ») : on voit combien d'associations demandent chaque chose, et les modules les plus demandés.
- **Réunions d'équipe** : notes en direct (enregistrement automatique), décisions, participants, associations évoquées, et actions « qui fait quoi ». Les actions apparaissent dans les relances de chacun.
- **Attribution** : bouton « Je m'en occupe » sur les fiches sans responsable. Une relance confiée à un collègue lui est signalée.
- **Tableau de bord** : sur 30 jours, 90 jours, 12 mois ou depuis le début, pour toute l'équipe ou une personne. Il montre :
  - les associations signées, avec le délai moyen depuis l'ajout et la comparaison à la période précédente ;
  - les associations en cours, le taux de signature, les échanges et les nouvelles associations ;
  - le pipeline actuel et l'entonnoir de conversion ;
  - les échanges par semaine et par personne ;
  - un tableau par membre ;
  - les motifs de perte et l'origine des associations.

  Chaque graphique a une vue « Tableau ». Sur téléphone, le tableau de bord se trouve dans « Plus ».

## Stockage : un JSON chiffré dans ce dépôt

Les données sont dans `data/crm.json`, **chiffrées** (AES-256-GCM, clé dérivée par PBKDF2-SHA-256 de la phrase de passe de l'équipe, 600 000 itérations).
Le dépôt peut donc être public, ce qu'exige GitHub Pages gratuit, sans exposer les noms, emails ni téléphones des contacts.

- Chaque membre se connecte avec **son propre token GitHub** (droit d'écriture sur ce dépôt) et la **phrase de passe commune**.
- Chaque modification devient un commit (« Mise à jour des données (login) »). Le message ne contient jamais de données.
- Plusieurs modifications rapprochées sont regroupées en un seul commit.
- Si deux personnes écrivent en même temps, l'app relit le fichier et rejoue ses modifications dessus : les changements de chacun sont conservés, au niveau du champ.
- Hors ligne, les modifications attendent (chiffrées) sur l'appareil et partent au retour du réseau.
- Les données des collègues sont récupérées toutes les minutes et à chaque retour sur l'onglet.
- Le workflow de déploiement ignore `data/**` : modifier les données ne reconstruit pas le site.
- Le format porte un numéro de version (`schemaVersion`). Les données V1 sont migrées automatiquement à la première ouverture en V2 (ajout des nouvelles rubriques et des modèles d'emails par défaut).
  Une ancienne version de l'app encore ouverte refuse d'écrire des données plus récentes et demande de recharger la page : elle ne peut pas effacer les nouveautés.

> ⚠️ Pour tester une branche en local (`npm run dev`), choisis une autre branche que `main` dans « Options avancées » à la connexion, par exemple une branche `essai` créée pour l'occasion.
> Sinon tu modifies les vraies données, et une migration de format bloquerait tes collègues tant que la nouvelle version n'est pas en ligne.

> ⚠️ La phrase de passe ne peut pas être récupérée. Si elle est perdue, les données le sont aussi : faites des exports réguliers.
> Si un membre quitte l'équipe : retirez-lui l'accès au dépôt et changez la phrase de passe (Réglages).

## Mise en route

1. **GitHub Pages** : Settings → Pages → Source : « GitHub Actions ». Avec un compte GitHub gratuit, Pages exige un dépôt **public**. Le contenu est chiffré, c'est prévu pour.
2. **Accès des collègues** : Settings → Collaborators → ajouter les deux autres comptes.
   Variante plus confortable : transférer le dépôt dans une organisation GitHub gratuite créée pour l'équipe.
3. **Tokens** : chacun crée un token.
   - Propriétaire du dépôt ou organisation : [token fine-grained](https://github.com/settings/personal-access-tokens/new), dépôt `prospection-assos` uniquement, permission *Contents : Read and write*.
   - Collaborateur sur le dépôt personnel d'un autre compte : GitHub ne propose parfois pas ce dépôt dans les tokens fine-grained. Utiliser alors un [token classique](https://github.com/settings/tokens/new?scopes=public_repo) avec la portée `public_repo` (`repo` si le dépôt est privé).
   - À la connexion, l'app vérifie que le **token** peut écrire, pas seulement le compte : un token en lecture seule est refusé avec une explication.
     Si les enregistrements échouent plus tard (token expiré…), un bandeau rouge l'indique et on colle un nouveau token dans Réglages → Token GitHub, sans perdre les modifications en attente.
4. Le premier qui ouvre le site choisit la phrase de passe et saisit les prénoms de l'équipe. Les suivants n'ont qu'à la saisir.

## Développement

```bash
npm install
npm run dev     # http://localhost:5173/prospection-assos/
npm test        # chiffrement, synchro (faux GitHub en mémoire), filtres, relances
npm run build
```

Stack : React 19, TypeScript, Vite, Tailwind CSS 4, React Router (HashRouter pour GitHub Pages), zod.

```
src/
  lib/crypto.ts         chiffrement AES-GCM / PBKDF2
  data/crmStore.ts      synchro GitHub : file d'attente, fusion des conflits, cache local
  data/ops.ts           opérations rejouables (put / patch / del)
  data/schema.ts        modèle de données et listes (étapes, secteurs…)
  domain/               logique métier (filtres, relances, actions, activité, modèles, mentions)
  pages/, components/   interface
```
