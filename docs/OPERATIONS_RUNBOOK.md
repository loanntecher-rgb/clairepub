# Runbook d'Exploitation — ClairEPUB (0 € fixe · < 45–60 min/semaine)

> **Objectif** : exploiter ClairEPUB de bout en bout à **0 € de frais fixes** avant la première vente, sans serveur à administrer ni base de données à sauvegarder, en consacrant **moins de 45 à 60 minutes par semaine** en phase de croisière grâce à Antigravity.  
> **Cadre vérifié** : France / UE, état réglementaire et tarifaire vérifié en **décembre 2026**.

---

## Checklist Passage en Production (5 min)

Toutes les vérifications techniques, en-têtes CSP (`public/_headers`), page `404.html`, CI/CD, Dependabot, monitoring uptime et `wrangler.webhook.jsonc` sont déjà prêts dans le dépôt. Pour ouvrir les ventes sur vos propres comptes :

1. **Clé Ed25519 personnelle (1 min)** : sur votre poste local (hors Git), exécuter :
   ```bash
   node scripts/keygen-license.mjs generate \
     --out-private ~/clairepub-ed25519.key \
     --out-public /tmp/clairepub-public-jwk.json
   ```
   Copier le JWK public dans `DEFAULT_LICENSE_PUBLIC_KEY_JWK` de `src/metadata/license.ts` et conserver `~/clairepub-ed25519.key` hors ligne (KeePassXC / Bitwarden).
2. **Mentions légales & e-mails réels (1 min)** : renseigner votre identité réelle (EI / SIREN / SIRET / adresse pro) et vos adresses e-mail routées (`contact@`, `retractation@`, `solidaire@`) dans `legal/index.html`, `en/legal/index.html` et `src/pages/legal-withdrawal.ts` (vérifier que la boîte de réception de `retractation@` reçoit bien un e-mail de test avant toute vente).
3. **Preflight strict & déploiement Cloudflare 0 € (2 min)** :
   ```bash
   npm run build && npm run check:prod -- --strict-live
   npx wrangler login
   npx wrangler deploy
   ```
4. **Paiements Creem (0 € fixe) & Worker webhook (1 min)** : créer les produits Indie (39 €) & Studio (99 €), déployer `npx wrangler deploy --config wrangler.webhook.jsonc` et charger les secrets (`CREEM_WEBHOOK_SECRET`, `ED25519_PRIVATE_KEY_PKCS8_B64`, `CREEM_STUDIO_PRODUCT_ID`). Optionnel : définir `VITE_CHECKOUT_INDIE_URL` / `VITE_CHECKOUT_STUDIO_URL` au build et `CLAIREPUB_PROD_URL` dans les variables GitHub Actions pour `.github/workflows/uptime.yml`.
5. **Aperçu HTTPS public prêt à publier à 0 € dès la création/push du dépôt GitHub** : le workflow `.github/workflows/deploy-pages.yml` publie automatiquement un miroir interactif complet sur **GitHub Pages** (`https://loanntecher-rgb.github.io/clairepub/`), pratique pour partager un lien de démonstration aux éditeurs pilotes dès le Jour 0.

---

## Vue d'ensemble des coûts & architecture 0 €

| Poste | Phase 0 (avant 1re vente) | Phase 1 (dès la 1re vente encaissée) |
|---|---:|---:|
| **Hébergement statique + CDN + HTTPS** (Cloudflare Workers Static Assets, usage commercial autorisé) | **0 €** | **0 €** (bande passante statique illimitée) |
| **Aperçu HTTPS public & CI/CD** (GitHub Pages + Actions + Dependabot) | **0 €** | **0 €** |
| **Base de données / Auth / Analytics tiers** | **0 €** (aucun) | **0 €** (licences Ed25519 hors-ligne) |
| **Nom de domaine + DNS + Email Routing** | **0 €** (`clairepub.workers.dev`) | **~10 €/an** (Cloudflare Registrar au prix coûtant, WHOIS + Email Routing inclus) |
| **Boîte e-mail support** | **0 €** (Proton Mail / Tuta dédiée) | **0 €** (redirection `contact@domaine` via Cloudflare Email Routing) |
| **Paiements & TVA mondiale (MoR)** | **0 € fixe** (**Creem** : 3,9 % + 0,40 $ TTC) | **0 € fixe** (Creem + option **Paddle** hors UE = 0 DES) |
| **Statut Micro-entreprise (INPI) + Plateforme Agréée (PA)** | **0 €** (Guichet Unique INPI + Indy/Abby/Tiime PA gratuite) | **0 € fixe** (URSSAF BNC 25,8 % uniquement sur CA encaissé) |
| **CI/CD & Monitoring disponibilité** | **0 €** (GitHub Actions `.github/workflows/uptime.yml` + Dependabot) | **0 €** |

---

## 1. Déploiement Cloudflare Workers Static Assets & Domaine propre

### 1.1 Déploiement initial à 0 € (`*.workers.dev`)

Prérequis : Node.js ≥ 22, compte Cloudflare gratuit (**aucune carte bancaire requise** ; ne pas activer R2 au jour 0).

Depuis `/home/antigravity/clairepub` :

```bash
# 1. Vérifier les dépendances, le typage, les tests unitaires, le build MPA et le preflight
npm ci --no-audit --no-fund
npm run typecheck
npm test
npm run build
npm run check:prod
# Avant d'ouvrir les ventes commerciales, vérifier le mode strict :
# npm run check:prod -- --strict-live

# 2. (Optionnel mais recommandé avant mise en prod) Vérifier E2E, @axe-core et sobriété
npm run test:e2e

# 3. Authentification Cloudflare (première fois uniquement)
npx wrangler login

# 4. Déploiement en production (lit wrangler.jsonc → ./dist + _headers + 404.html)
npx wrangler deploy
```

> **Note technique Cloudflare (`wrangler preview` vs `wrangler deploy`)** : les URLs temporaires `wrangler preview` peuvent ignorer `not_found_handling: "404-page"` et les règles `_headers` sur les réponses 404. Vérifiez toujours `404.html` et les en-têtes `Content-Security-Policy` sur le déploiement réel (`npx wrangler deploy`) ou localement via `npx wrangler dev`.

### 1.2 Vérification post-déploiement des routes MPA & en-têtes sécurité

Après `npx wrangler deploy`, vérifier HTTP `200`, les en-têtes CSP (`curl -I`) et le `<title>` propre de chaque route statique :
- `/` (atelier EPUB 3 principal)
- `/onix-196/` et `/en/onix-196/` (générateur autonome ONIX 196 + Schema.org OPF + Display Guide 2.1)
- `/verificateur-epub-eaa/` et `/en/epub-accessibility-checker/` (page d'entrée SEO & guide 22 règles)
- `/legal/` et `/en/legal/` (mentions légales EI, vie privée 0 cookie, CGV, bouton de rétractation en ligne)
- `/robots.txt`, `/sitemap.xml`, `/manifest.webmanifest`, et une URL inexistante (`/__404_check__` → HTTP `404` avec la page bilingue `404.html`)

### 1.3 Passage au domaine propre autofinancé (après la 1re vente)

1. **Achat au prix coûtant** : dans le tableau de bord Cloudflare → *Domain Registration → Register Domains*, acheter un domaine (`.com` ~10–11 $/an ou `.eu`/`.fr` équivalent ; WHOIS privacy et DNSSEC inclus).
2. **Rattachement au Worker** : *Workers & Pages → `clairepub` → Settings → Domains & Routes → Add Custom Domain* (certificat TLS automatique, redirection HTTPS forcée).
3. **Mettre à jour les URLs canoniques** : remplacer le domaine par défaut dans `public/sitemap.xml`, `public/robots.txt`, les balises `canonical`/`hreflang`/`og:url` des pages HTML et les liens de support sur `/legal/` et `/en/legal/`, puis relancer `npm run build && npm run check:prod -- --strict-live && npx wrangler deploy`.
4. **Cloudflare Email Routing gratuit** : dans *Domaine → Email → Email Routing*, créer `contact@`, `retractation@` et `solidaire@` redirigés vers votre boîte gratuite dédiée (Proton Mail / Tuta) pour la réception à 0 €, et tester l'envoi effectif vers `retractation@` avant toute vente. *(Rappel : Cloudflare Email Routing est gratuit pour recevoir ; pour répondre avec votre adresse personnalisée, configurer un alias SMTP sortant gratuit type Brevo Free ou répondre depuis la boîte support transparente).*

### 1.4 Monitoring de disponibilité souverain & Dependabot à 0 € (déjà inclus)

- **`.github/workflows/uptime.yml`** : vérifie toutes les 6 h (et manuellement via `workflow_dispatch`) HTTP `200` + marqueur `ClairEPUB` sur les 7 routes MPA et HTTP `404` sur une route inexistante. Définir la variable de dépôt GitHub `CLAIREPUB_PROD_URL` (ex. `https://clairepub.com`) pour activer en plus la vérification des en-têtes `Content-Security-Policy`, `X-Content-Type-Options` et `X-Frame-Options` (à défaut, le workflow teste automatiquement le miroir GitHub Pages).
- **`.github/dependabot.yml`** : déjà configuré (fréquence mensuelle pour `npm` et `github-actions`).

---

## 2. Paiements Merchant of Record à 0 € fixe (Creem & Paddle)

> **Pourquoi un MoR (et pas Stripe standard) ?** Le Merchant of Record est revendeur légal face au client final (`Client → MoR → Votre micro-entreprise`). Il collecte et reverse la TVA/GST mondiale dès la 1re vente (UE, UK, Suisse, US, etc.), valide les n° TVA B2B (VIES), émet les factures clients, encaisse les litiges et vous verse votre part par auto-facture B2B. **Ne pas utiliser Lemon Squeezy** (inscriptions fermées le 16 nov. 2026, arrêt définitif le 31 mars 2027).

### 2.1 Configuration Creem (recommandé au Jour 0 — 0 € fixe)

- **Entité légale** : Armitage Labs OÜ (**Estonie, UE**).
- **Tarifs vérifiés (déc. 2026)** : **0 € fixe**, **3,9 % + 0,40 $** sur le TTC (aucune surcharge carte UE/internationale ; ne pas activer les options payantes affiliés +2 % ou panier abandonné +5 % si inutiles).
- **Catalogue produits à créer dans Creem** :
  1. `ClairEPUB — Licence Indépendant` : **39 € TTC**, paiement unique, 1 poste (`metadata.tier = "indie"`, `metadata.seats = 1`).
  2. `ClairEPUB — Licence Éditeur / Studio` : **99 € TTC**, paiement unique, 5 postes (`metadata.tier = "studio"`, `metadata.seats = 5`).
- **Stratégie de retrait (payout) anti-érosion** :
  - Creem prélève **7 € ou 1 %** (le plus élevé) par virement (minimum 50 €, versements le 1er et le 15 du mois).
  - **Règle d'or** : paramétrer le seuil ou déclencher les retraits de façon groupée dès **≥ 350 €** (frais ≤ 2 %) et idéalement **≥ 700 €** (exactement 1 %, plancher de 7 € absorbé).
- **Économie unitaire estimée (micro-entreprise BNC 2026 en franchise de TVA, retraits groupés)** :
  - Licence Indépendant **39 € TTC** → net avant IR ≈ **~22,50 €** ;
  - Licence Éditeur/Studio **99 € TTC** → net avant IR ≈ **~57,00 €**.
- **Obligation DES (Creem = UE)** :
  1. Demander gratuitement un **numéro de TVA intracommunautaire** sur votre espace professionnel `impots.gouv.fr` *(cela ne fait PAS perdre la franchise en base de TVA en France !)*.
  2. Renseigner ce numéro dans votre profil vendeur Creem.
  3. **Uniquement les mois où un virement Creem est encaissé** : déposer en 2 minutes la **Déclaration Européenne de Services (DES)** gratuite sur `douane.gouv.fr` avant le 10e jour ouvrable du mois suivant (en indiquant le n° TVA estonien d'Armitage Labs OÜ figurant sur l'auto-facture et le montant reversé). Mois sans virement = **0 DES à déposer**.

### 2.2 Ajout ou migration optionnelle vers Paddle (0 DES)

Une fois votre **nom de domaine propre** actif avec toutes les pages légales complètes (`/legal/`, `/en/legal/`, prix TTC, politique de remboursement 14 j, e-mail de support sur le domaine) :
- **Entité légale** : Paddle.com Market Ltd (**Royaume-Uni, hors UE**).
- **Tarifs** : **0 € fixe**, **5 % + 0,50 $** sur TTC (international et PayPal inclus), **0 € de frais de virement SEPA en EUR** (seuil 100 $, mensuel).
- **Avantage administratif majeur** : prestation B2B exportée hors UE → **aucune DES mensuelle à déposer**.
- **Prérequis review domaine Paddle** : domaine propre (pas `*.workers.dev`), description exacte du logiciel, mentions légales + CGV + remboursement 14 j visibles sans connexion.
- **Clés hors-ligne** : Paddle n'émet pas de clés Ed25519 natives ; adapter simplement la vérification de signature webhook (en-tête `Paddle-Signature`) pour appeler la même fonction `signLicensePayloadPkcs8()` de `src/worker/license-webhook.ts`.

---

## 3. Cadre administratif & légal France / UE (état décembre 2026)

### 3.1 Création Micro-entreprise à 0 € (INPI)
- **Portail unique officiel (0 € strict)** : créer le statut d'Entrepreneur Individuel (micro-entreprise) exclusivement sur **Guichet Unique INPI** (`https://formalites.entreprises.gouv.fr`). Ignorer les intermédiaires commerciaux facturant 50–150 €.
- **Activité** : activité libérale non réglementée (**BNC SSI** — édition/conception d'outils logiciels) :
  - Cotisations sociales URSSAF 2026 : **25,6 % + 0,2 % CFP = 25,8 %** du CA encaissé (**0 €** si CA = 0 €, déclaration mensuelle ou trimestrielle obligatoire même à 0 €).
  - Plafond annuel micro-entreprise 2026 (BNC/services) : **83 600 €**.
  - Franchise en base de TVA 2026 maintenue : **37 500 €** (seuil de base) / **41 250 €** (seuil majoré). Mention obligatoire sur factures France : *« TVA non applicable, art. 293 B du CGI »*.
  - **CFE** : **0 €** la première année civile (remplir la déclaration initiale `1447-C` avant le 31 décembre), puis exonération totale tant que le CA annuel est **≤ 5 000 €**.
  - **Compte dédié** : un compte gratuit dédié (ex. Indy, Shine Free) sépare proprement les virements MoR dès le 1er euro (obligatoire légalement si CA > 10 000 € pendant 2 années civiles consécutives).

### 3.2 Facturation électronique — Plateforme Agréée (PA) gratuite (en vigueur depuis sept. 2026)
- **Depuis le 1er septembre 2026**, toute entreprise française (y compris micro-entrepreneur en franchise de TVA) doit être inscrite sur une **Plateforme Agréée (PA)** pour la **réception** de factures électroniques.
- **Action à 0 €** : activer une offre PA gratuite vérifiée (**Indy**, **Abby** ou **Tiime** proposent la réception PA à **0 €**) et vérifier l'inscription dans l'annuaire PPF/DGFiP.
- **Échéance suivante à anticiper** : **1er septembre 2027** pour l'émission électronique B2B France et l'**e-reporting** (ventes internationales B2B dont auto-factures MoR).

### 3.3 Mentions légales, bouton de rétractation juin 2026 & RGPD
- **Mentions légales (LCEN)** : renseigner nom, prénom, mention *« Entrepreneur Individuel »* (EI), SIRET, adresse, e-mail de contact et hébergeur (Cloudflare) dans `/legal/` et `/en/legal/` avant la première vente.
- **Bouton de rétractation en ligne (obligatoire depuis le 19 juin 2026 — Directive UE 2023/2673 / Ordonnance n° 2026-2)** :
  - ClairEPUB inclut déjà un **bouton + formulaire interactif de rétractation en ligne** accessible directement sur `/legal/` et `/en/legal/` (générant un récépissé horodaté local + lien `mailto:` pré-rempli) ainsi que la politique commerciale honnête **« Remboursé sous 14 jours sur simple demande »** (et lien vers le portail acheteur Creem/Paddle).
  - En cas de demande de rétractation sous 14 jours : exécuter le remboursement intégral dans le tableau de bord Creem/Paddle sous 48 h ouvrées et accuser réception par e-mail.
- **Médiation de la consommation (art. L612-1)** : en vente B2B ou via un MoR (où le contrat consommateur B2C est juridiquement conclu avec le MoR), vous n'avez pas à financer de médiateur au Jour 0. Si vous ouvrez ultérieurement de la vente B2C directe en France sans MoR, adhérer à un médiateur agréé (ex. CM2C, ~48 €/3 ans).
- **RGPD & Cookies** : 0 fichier uploadé, 0 cookie publicitaire ou analytique tiers → **aucun bandeau cookies CNIL requis**. Conserver uniquement les e-mails de support et les pièces comptables légales (auto-factures MoR, 10 ans).

---

## 4. Gestion des clés Ed25519, Licences Solidaires 0 € & Webhook Creem

### 4.1 Générer et protéger la paire de clés Ed25519 de production

Depuis `/home/antigravity/clairepub` :

```bash
# 1. Générer la paire Ed25519 (la clé privée est écrite en mode 0600, JWK public exporté)
node scripts/keygen-license.mjs generate \
  --out-private ~/clairepub-ed25519.key \
  --out-public /tmp/clairepub-public-jwk.json
```

2. **Installer la clé publique dans l'app** : copier le JSON **Public Key JWK** affiché dans `DEFAULT_LICENSE_PUBLIC_KEY_JWK` de `src/metadata/license.ts`, puis reconstruire et déployer (`npm test && npm run build && npm run check:prod -- --strict-live && npx wrangler deploy`).
3. **Protéger la clé privée hors Git** :
   - `.gitignore` bloque déjà `*.key`, `*.pem`, `*.private.json`, `.env*` et `.dev.vars*`.
   - Conserver `~/clairepub-ed25519.key` hors du dossier du dépôt, dans un gestionnaire de mots de passe chiffré (ex. KeePassXC / Bitwarden) + sauvegarde chiffrée hors-ligne.
   - Ne **jamais** coller la clé privée dans un prompt, une issue GitHub, un e-mail ou un fichier suivi par Git.

### 4.2 Émettre manuellement une licence solidaire 0 € (ou pilote / commande directe)

```bash
# Émettre une licence Éditeur/Studio solidaire (5 postes, 0 €)
node scripts/keygen-license.mjs sign \
  --private-key ~/clairepub-ed25519.key \
  --tier studio \
  --seats 5 \
  --id "SOLIDAIRE-2027-001" \
  --holder "Bibliothèque Adaptée Exemple"

# Vérifier immédiatement la clé générée avant envoi (signature 64 o + schéma)
node scripts/keygen-license.mjs verify \
  --public-key /tmp/clairepub-public-jwk.json \
  --key "CLAIR-..."
```

> Tenir un journal local minimal (fichier texte ou tableur chiffré hors Git) avec `date | id | tier | seats | holder | motif (solidaire / pilote / commande)` pour votre suivi.

### 4.3 Déployer le Worker webhook Creem (`src/worker/license-webhook.ts`)

Le Worker `src/worker/license-webhook.ts` vérifie la signature HMAC-SHA256 (`creem-signature`) en temps constant, limite la charge utile à 256 KiB, traite `checkout.completed`, déduit le `tier` (`indie` 1 poste vs `studio` 5 postes via `metadata.tier`, `CREEM_STUDIO_PRODUCT_ID` ou nom du produit) et retourne `{ ok: true, licenseKey, payload }` sans aucune base de données. Sa configuration **`wrangler.webhook.jsonc`** est déjà committée à la racine du dépôt.

1. Déployer le Worker webhook et charger les secrets (jamais en clair dans le dépôt) :
   ```bash
   npx wrangler deploy --config wrangler.webhook.jsonc
   npx wrangler secret put CREEM_WEBHOOK_SECRET --config wrangler.webhook.jsonc
   npx wrangler secret put ED25519_PRIVATE_KEY_PKCS8_B64 --config wrangler.webhook.jsonc
   npx wrangler secret put CREEM_STUDIO_PRODUCT_ID --config wrangler.webhook.jsonc
   ```
   *(Pour `ED25519_PRIVATE_KEY_PKCS8_B64`, coller le contenu exact de `clairepub-ed25519.key` — format brut Base64 PKCS#8 ou PEM accepté.)*
2. Dans **Creem → Developers → Webhooks**, enregistrer l'URL HTTPS `https://clairepub-license-webhook.<votre-sous-domaine>.workers.dev` pour l'événement `checkout.completed`.
3. **Livraison de la clé au client** :
   - *Option A (0 serveur d'envoi supplémentaire)* : utiliser le mécanisme de clés/fulfillment de Creem ou envoyer le `licenseKey` retourné par le Worker via l'API de fulfillment / e-mail transactionnel.
   - *Option B (envoi e-mail automatique 0 €)* : relayer `licenseKey` depuis le Worker vers **Resend Free** (3 000 e-mails/mois, 100/jour, sans CB) ou **Brevo Free** (300 e-mails/jour, UE/RGPD) à l'adresse `event.object.customer.email`.

---

## 5. Routine de maintenance assistée par Antigravity (< 45–60 min/semaine)

### 5.1 Hebdomadaire — 15 à 30 minutes
1. **Support asynchrone** (SLA honnête annoncé : **48–72 h ouvrées**, pas de chat temps réel) :
   - Répondre aux demandes de licences solidaires 0 € (2 min avec `scripts/keygen-license.mjs sign`).
   - Traiter toute demande de remboursement sous 14 jours via le tableau de bord Creem/Paddle.
   - Pour tout bug reproductible sur un EPUB réel (anonyme ou extrait XHTML minimal fourni par l'utilisateur) :
     1. Ouvrir Antigravity dans le projet (le script `/home/antigravity/env-setup.sh` et le skill `clairepub-ops` chargent automatiquement le contexte et les invariants).
     2. Demander à Antigravity : *« Reproduis ce cas limite dans `tests/unit/corpus.test.ts`, applique un correctif déterministe minimal sans ajouter de dépendance runtime, puis vérifie `npm run typecheck && npm test && npm run build && npm run check:prod && npm run test:e2e`. »*
     3. Vérifier que le budget poids reste respecté (atelier `< 95 KiB` gz, pages SEO `< 50 KiB` gz) puis exécuter `npx wrangler deploy`.

### 5.2 Mensuelle — 15 minutes
1. **Dépendances & sécurité** : examiner les PR **Dependabot** (`devDependencies` et `fflate`), fusionner uniquement si la CI passe (1 seule dép. runtime `fflate`, poids `dist/` validé, 100 % tests verts).
2. **Administratif 0 stress** :
   - Déclaration mensuelle (ou trimestrielle) URSSAF sur `autoentrepreneur.urssaf.fr` (même si 0 €).
   - **DES sur `douane.gouv.fr`** (2 min) **uniquement** si un virement Creem a été encaissé ce mois-là.
   - Vérifier la boîte de réception de votre **Plateforme Agréée (PA)** gratuite (Indy/Abby/Tiime).

### 5.3 Trimestrielle — 30 minutes (Veille normative ultra-stable)
Vérifier en 15 minutes (avec Antigravity) si l'un des 4 standards de référence a publié une révision mineure :
1. **W3C EPUB Accessibility 1.1 / 1.2 & Display Guide 2.1** (`w3.org/TR/epub-a11y-11/` & `w3c/epub-specs`) ;
2. **EDItEUR ONIX Codelist 196 & 143** (nouveaux codes ajoutés — les anciens codes ne sont jamais supprimés) ;
3. **Qualebook JSON (CC BY-SA — EDRLab / SNE)** (nouvelles recommandations d'accessibilité ou sobriété) ;
4. **Arcom / Directive EAA** (éventuelle mise à jour du modèle de déclaration ou d'exemption charge disproportionnée).

Si une table statique évolue : mettre à jour `src/metadata/onix-crosswalk.ts`, `src/metadata/display-guide.ts` ou `src/core/auditor.ts` avec Antigravity, ajouter les tests unitaires, vérifier CI + budget poids, et déployer.

### 5.4 Procédure d'urgence & Rollback (2 minutes)
- **Régression en production** : revenir instantanément à la version précédente déployée sur Cloudflare Workers :
  ```bash
  npx wrangler deployments list
  npx wrangler rollback
  ```
- **Rotation ou compromission suspectée de la clé privée Ed25519** :
  1. Générer une nouvelle paire (`node scripts/keygen-license.mjs generate --out-private ~/clairepub-ed25519-v2.key --out-public /tmp/public-jwk-v2.json`).
  2. Remplacer `ED25519_PRIVATE_KEY_PKCS8_B64` dans le Worker webhook (`npx wrangler secret put ED25519_PRIVATE_KEY_PKCS8_B64 --config wrangler.webhook.jsonc`).
  3. Mettre à jour `DEFAULT_LICENSE_PUBLIC_KEY_JWK` dans `src/metadata/license.ts` et, pour une rotation sans coupure, conserver l'ancienne clé publique dans le tableau `TRUSTED_LICENSE_PUBLIC_KEYS` afin que les licences légitimes déjà émises restent valides hors-ligne (ou la retirer en cas de compromission avérée et réémettre les clés légitimes), puis reconstruire et redéployer.
