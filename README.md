# ClairEPUB

**Atelier local d’accessibilité EPUB 3, textes alternatifs & métadonnées ONIX 196 (EAA · W3C · Qualebook · Arcom)**

> **100 % dans votre navigateur · 0 octet envoyé sur un serveur · 0 IA générative · 0 cookie tiers.**

---

## English Summary

**ClairEPUB** is a local-first, deterministic, zero-upload browser workbench for **EPUB 3** accessibility remediation under the **European Accessibility Act (EAA)**, **W3C EPUB Accessibility 1.1**, **WCAG 2.1 AA**, and **EDItEUR ONIX 3.0/3.1 Codelist 196**:

- **100% client-side**: manuscripts never leave your machine (works offline via PWA Service Worker).
- **22 deterministic audit rules** across 6 categories (OCF 3.3, Language & Headings, Navigation & DPUB-ARIA, Images/Tables/Links, Schema.org Metadata, CSS Contrast & Qualebook Sobriety).
- **1-click mechanical fixes** with line-by-line before/after diff preview and strict XML + OCF (`mimetype` stored uncompressed at byte offset 0) preservation.
- **Visual Alt-Text Studio** with local thumbnails and Excel/LibreOffice-ready **UTF-8 BOM CSV roundtrip** for authors/editors.
- **Live Schema.org (`content.opf`) ↔ ONIX 3.0/3.1 Codelist 196 (+ Codelist 143 hazards)** crosswalk & **W3C Accessibility Metadata Display Guide 2.1** preview (FR/EN) — also available standalone without loading an EPUB at `/onix-196/` and `/en/onix-196/`.
- **Printable HTML/Markdown compliance reports** separating automated checks from mandatory human verifications, plus **Arcom (FR) / EAA (EN)** declaration templates.
- **Ultra-lean MPA stack**: Vanilla TypeScript + Vite 6 + **`fflate`** as the sole runtime dependency (main workbench **< 95 KiB gzipped**, standalone SEO/legal pages **< 50 KiB gzipped** without importing `fflate`), **0 external requests**, **€0/month hosting** on Cloudflare Workers Static Assets, and offline **Ed25519** license verification via Web Crypto.

---

## Pages statiques autonomes (SEO & conformité légale FR/EN)

ClairEPUB est construit en **MPA statique ultra-léger** (zéro requête externe, `<title>` / `<meta description>` / `hreflang` FR↔EN dédiés, cache-first PWA) :

| Route FR | Route EN | Rôle |
|---|---|---|
| `/` | `/` *(sélecteur FR/EN)* | **Atelier principal EPUB 3** (audit 22 règles, réparations mécaniques + diff, atelier Alt-Text CSV, OPF ↔ ONIX 196, export EPUB/HTML/MD/Arcom). |
| `/onix-196/` | `/en/onix-196/` | **Générateur autonome ONIX 3.0/3.1 Codelist 196 + Schema.org `content.opf` + Aperçu W3C Display Guide 2.1** utilisable immédiatement sans charger d'EPUB (préréglages 1-clic, copie XML/OPF, export CSV distributeur, sans `fflate`). |
| `/verificateur-epub-eaa/` | `/en/epub-accessibility-checker/` | **Page d'entrée SEO & guide EAA / Qualebook** détaillant les 22 règles locales, le rappel honnête de l'exemption micro-entreprises et les limites EPUB 2 / Fixed-Layout. |
| `/legal/` | `/en/legal/` | **Mentions légales EI, vie privée 0 cookie / 0 tracker, CGV honnêtes, tarif solidaire 0 €**, et **bouton + formulaire interactif de rétractation en ligne** (conforme à l'obligation UE/FR du 19 juin 2026, avec récépissé horodaté local). |

---

## Promesse honnête & périmètre

- **Confidentialité absolue** : tout le parsing ZIP/XML, l’audit, la réparation et la sérialisation s’exécutent en mémoire dans le navigateur (0 requête réseau sortante durant tout le cycle EPUB).
- **100 % déterministe** : aucune IA générative n’invente de descriptions d’images ; chaque correction mécanique affiche son diff ligne par ligne avant application.
- **Distinction contrôles automatisés / humains** : ClairEPUB complète — et ne remplace pas — la validation finale avec `EPUBCheck`, `Ace by DAISY` et un test au lecteur d’écran (Thorium Reader, NVDA, VoiceOver). Il ne délivre pas de certification juridique.
- **Mode lecture seule honnête** : les fichiers **EPUB 2** et **Fixed-Layout (`pre-paginated`)** sont détectés automatiquement ; l’audit, la fiche W3C Display Guide 2.1 et ONIX 196 restent actifs, tandis que la réécriture automatique est désactivée (ciblée EPUB 3 reflowable en v1).
- **Gratuité à vie & modèle juste** : audit 22 règles, aperçu diff, fiche Display Guide 2.1, générateur autonome OPF + ONIX 196 et livre démo intégré (12 anomalies réelles) sont 100 % gratuits sans compte. Les licences hors-ligne uniques (Indépendant 39 € TTC, Éditeur/Studio 99 € TTC, **solidaire 0 €** pour associations handicap visuel & bibliothèques adaptées) débloquent l’export EPUB personnel, le CSV Alt-Text et les dossiers imprimables.

---

## Environnement reproductible & installation locale

Prérequis : **Node.js 20+** (recommandé **22+**, `node -v`).

Dans un environnement cloud Antigravity, exécutez le script idempotent `/home/antigravity/env-setup.sh` (vérification Node/npm, synchronisation `npm ci`, vérification/installation non-interactive de Playwright Chromium, et génération du skill projet `/home/antigravity/.agents/skills/clairepub-ops/SKILL.md`) :

```bash
bash /home/antigravity/env-setup.sh
```

Installation et vérification manuelles depuis `/home/antigravity/clairepub` :

```bash
# 1. Installer les dépendances (fflate unique dépendance runtime)
npm ci

# 2. Lancer le serveur de développement
npm run dev

# 3. Vérification TypeScript stricte
npm run typecheck

# 4. Suite unitaire Vitest (OCF binaire, audit 22 règles, réparateur, corpus multi-outils
#    tests/unit/corpus.test.ts [Calibre, Word/LibreOffice, InDesign %20, EPUB 2, FXL, EPUB 3 100/100],
#    CSV, ONIX 196, Display Guide, rapports, Ed25519)
npm test

# 5. Build de production MPA (atelier < 95 KiB gz, pages SEO/légales/404 < 50 KiB gz)
npm run build

# 6. Contrôle preflight production (budgets, _headers CSP, 404.html, 1 dep runtime, statut clés/légal)
npm run check:prod
# Mode strict avant ouverture des ventes (exige clé Ed25519 perso + mentions légales EI/SIRET) :
# npm run check:prod -- --strict-live

# 7. Générer un aperçu HTML autonome hors-ligne (0 serveur, 0 requête externe, hors dist/)
npm run build:standalone -- --out ./clairepub-offline.html

# 8. Tests E2E, accessibilité (@axe-core FR/EN clair/sombre) & sobriété (Playwright)
npx playwright install chromium
npm run test:e2e
```

---

## Déploiement à 0 €/mois (Cloudflare Workers Static Assets & GitHub Pages)

La configuration [`wrangler.jsonc`](wrangler.jsonc) déploie `./dist` (incluant [`public/_headers`](public/_headers) et [`404.html`](404.html)) sur **Cloudflare Workers Static Assets** (offre gratuite autorisant un usage commercial, zéro serveur de base de données, zéro cookie tiers).

```bash
# Construire le bundle statique MPA et lancer le preflight
npm run build && npm run check:prod

# Connexion Cloudflare (1re fois uniquement)
npx wrangler login

# Déployer à 0 €
npx wrangler deploy
```

> Pour un aperçu HTTPS statique à 0 € sur **GitHub Pages** (sous-chemin `/clairepub/`), le workflow [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) compile automatiquement avec `VITE_BASE_PATH="/clairepub/"` sans impacter la build racine `/` de Cloudflare Workers.
> Pour la procédure complète (domaine propre Cloudflare Registrar ~10 €/an autofinancé, Cloudflare Email Routing gratuit, Creem / Paddle, micro-entreprise INPI, Plateforme Agréée gratuite, routine `< 1 h/semaine`), consultez [`docs/OPERATIONS_RUNBOOK.md`](docs/OPERATIONS_RUNBOOK.md).
> Pour la trousse de lancement Semaines 1–4 (e-mails pilotes FR/EN, protocole d'essai 15 min, annuaires gratuits), consultez [`docs/LAUNCH_KIT_FR_EN.md`](docs/LAUNCH_KIT_FR_EN.md).

---

## Génération des clés Ed25519 & licences hors-ligne

ClairEPUB vérifie les licences **100 % hors-ligne** côté navigateur via l’API native `crypto.subtle` (Ed25519), avec support de rotation multi-clés (`TRUSTED_LICENSE_PUBLIC_KEYS`). Le script zero-dep [`scripts/keygen-license.mjs`](scripts/keygen-license.mjs) gère tout le cycle cryptographique :

### 1. Générer la paire de clés Ed25519 de production

```bash
node scripts/keygen-license.mjs generate \
  --out-private ~/clairepub-ed25519.key \
  --out-public ./public-jwk.json
```

1. Copiez le **Public Key JWK** affiché dans `DEFAULT_LICENSE_PUBLIC_KEY_JWK` de [`src/metadata/license.ts`](src/metadata/license.ts).
2. Conservez `~/clairepub-ed25519.key` (clé privée PKCS#8 Base64, permissions `0600`) **hors du dépôt Git** (coffre-fort local et/ou secret Cloudflare).

### 2. Signer une licence manuellement (ex. licence solidaire 0 € ou commande directe)

```bash
node scripts/keygen-license.mjs sign \
  --private-key ~/clairepub-ed25519.key \
  --tier studio \
  --seats 5 \
  --id "SOLIDAIRE-2026-001" \
  --holder "Association Exemple"
```

### 3. Vérifier une clé `CLAIR-...` en ligne de commande

```bash
node scripts/keygen-license.mjs verify \
  --public-key ./public-jwk.json \
  --key "CLAIR-..."
```

---

## Branchement du webhook Creem (paiement sans frais fixes)

Un Worker Cloudflare minimaliste de référence est fourni dans [`src/worker/license-webhook.ts`](src/worker/license-webhook.ts) avec sa configuration [`wrangler.webhook.jsonc`](wrangler.webhook.jsonc) pour émettre automatiquement une clé Ed25519 à réception du webhook Creem `checkout.completed` (vérification HMAC-SHA256 en temps constant de l’en-tête `creem-signature`, limite 256 KiB, aucune base de données requise).

### Déploiement & secrets requis sur le Worker webhook

```bash
# Déployer le Worker webhook dédié
npx wrangler deploy --config wrangler.webhook.jsonc

# Secret de signature HMAC-SHA256 fourni par le tableau de bord Creem
npx wrangler secret put CREEM_WEBHOOK_SECRET --config wrangler.webhook.jsonc

# Clé privée Ed25519 PKCS#8 Base64 générée par scripts/keygen-license.mjs
npx wrangler secret put ED25519_PRIVATE_KEY_PKCS8_B64 --config wrangler.webhook.jsonc

# (Optionnel) ID produit Creem correspondant à l'offre Éditeur / Studio (5 postes)
npx wrangler secret put CREEM_STUDIO_PRODUCT_ID --config wrangler.webhook.jsonc
```

### Configuration côté Creem

1. Créez vos produits **Indépendant** (39 € TTC, 1 poste) et **Éditeur / Studio** (99 € TTC, 5 postes) dans Creem.
2. Configurez l'URL HTTPS du Worker déployé dans *Creem → Developers → Webhooks* pour l’événement `checkout.completed`.
3. Reliez la réponse `{ ok: true, licenseKey, payload }` à votre mécanisme de livraison client (fulfillment Creem ou e-mail transactionnel).
4. *(Optionnel)* Renseignez `VITE_CHECKOUT_INDIE_URL` et `VITE_CHECKOUT_STUDIO_URL` au build pour afficher les boutons d'achat directs dans l'onglet Export/Licence.

---

## Documentation d'exploitation & lancement

- **Runbook d'exploitation (0 € fixe · < 45–60 min/semaine)** : [`docs/OPERATIONS_RUNBOOK.md`](docs/OPERATIONS_RUNBOOK.md) — checklist 5 min passage en prod, Cloudflare Workers, domaine autofinancé + Email Routing, Creem & Paddle, micro-entreprise INPI, Plateforme Agréée gratuite, bouton de rétractation juin 2026, gestion Ed25519 et routine Antigravity.
- **Trousse de lancement FR/EN (Semaines 1 à 4)** : [`docs/LAUNCH_KIT_FR_EN.md`](docs/LAUNCH_KIT_FR_EN.md) — rappel juridique honnête EAA, 4 modèles d'e-mails respectueux, protocole pilote en 15 minutes (`EPUBCheck` + `Thorium Reader`) et fiches prêtes à copier pour annuaires gratuits.
- **Script d'environnement reproductible** : `/home/antigravity/env-setup.sh` (configure l'environnement cloud et génère le skill projet `/home/antigravity/.agents/skills/clairepub-ops/SKILL.md`).

---

## Architecture du dépôt

```text
clairepub/
├── index.html                          # Atelier principal EPUB 3 (FR/EN) + skip-link
├── 404.html                            # Page 404 bilingue FR/EN accessible (zéro CSS inline)
├── onix-196/index.html                 # Générateur autonome ONIX 196 + OPF + Display Guide (FR)
├── en/onix-196/index.html              # Standalone ONIX 196 + OPF + Display Guide (EN)
├── verificateur-epub-eaa/index.html    # Page SEO & guide 22 règles EAA/Qualebook (FR)
├── en/epub-accessibility-checker/index.html # SEO landing & 22-rule EAA guide (EN)
├── legal/index.html                    # Mentions légales, vie privée, CGV & rétractation en ligne (FR)
├── en/legal/index.html                 # Legal notice, privacy, terms & online withdrawal (EN)
├── public/                             # _headers (CSP/sécurité/cache), favicon.svg, manifest.webmanifest, sw.js, robots.txt, sitemap.xml
├── src/
│   ├── types/epub.ts                   # Contrats TypeScript stricts partagés
│   ├── core/                           # ZIP OCF strict (fflate), parser XML strict (%20 / chemins relatifs), contraste WCAG, audit 22 règles, réparateur + diffs, livre démo
│   ├── metadata/                       # CSV Alt-Text (BOM RFC 4180), crosswalk ONIX 196/143, W3C Display Guide 2.1, rapports HTML/MD + Arcom/EAA, licence Ed25519 + rotation
│   ├── i18n/                           # Dictionnaires FR / EN sans dépendance
│   ├── ui/                             # Interface éditoriale WCAG AA/AAA, mode sombre, @media print, 0 webfont
│   ├── pages/                          # Scripts MPA ultra-légers (page-chrome, onix-standalone sans fflate, legal-withdrawal)
│   └── worker/license-webhook.ts       # Worker Cloudflare durci pour webhook Creem
├── scripts/
│   ├── keygen-license.mjs              # CLI Node 22 zero-dep (generate --out-public / sign / verify Ed25519)
│   ├── preflight-prod.mjs              # Contrôle preflight production (`npm run check:prod`)
│   └── build-standalone-html.mjs       # Générateur d'aperçu HTML autonome hors-ligne (`npm run build:standalone`)
├── docs/
│   ├── LAUNCH_KIT_FR_EN.md             # Trousse de lancement Semaines 1–4, 4 e-mails FR/EN, protocole pilote 15 min, annuaires
│   └── OPERATIONS_RUNBOOK.md           # Runbook exploitation 0 € (< 1 h/semaine avec Antigravity)
├── tests/
│   ├── unit/                           # Suites Vitest dont tests/unit/corpus.test.ts & license/webhook complet
│   └── e2e/                            # Suites Playwright (parcours complet + OCF binaire, @axe-core FR/EN light/dark, 404, sobriété)
├── .gitignore                          # Exclusions build, caches, rapports et clés/secrets (*.key, *.pem, .env*, .dev.vars*)
├── wrangler.jsonc                      # Configuration Cloudflare Workers Static Assets (0 €, not_found_handling: 404-page)
├── wrangler.webhook.jsonc              # Configuration Worker Cloudflare dédié au webhook Creem
└── .github/
    ├── dependabot.yml                  # Mises à jour automatisées npm & GitHub Actions
    └── workflows/                      # ci.yml, deploy-pages.yml (GitHub Pages 0 €), uptime.yml (monitoring HTTP 200 & headers)
```
