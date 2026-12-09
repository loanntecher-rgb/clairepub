# Trousse de Lancement FR/EN — ClairEPUB (Semaines 1 à 4)

> **Principes directeurs** : zéro spam, zéro marketing agressif, zéro fausse urgence, **honnêteté juridique et technique totale**. Chaque prise de contact est individuelle, courte, sourcée et utile même si le destinataire n'utilise que la partie gratuite.

---

## 0. Rappel de sincérité juridique (EAA / Directive UE 2019/882)

Avant toute prise de contact ou publication, respecter systématiquement ces **4 règles d'honnêteté** :

1. **Exemption des micro-entreprises** : les micro-entreprises (**moins de 10 salariés ET chiffre d'affaires ou total de bilan annuel ≤ 2 M€**) sont **légalement exemptées** des obligations de l'European Accessibility Act (EAA) pour la fourniture de livres numériques. Ne **jamais** laisser entendre à un auteur indépendant ou à une micro-maison d'édition qu'il risque une amende Arcom s'il est exempté. En revanche, il est factuel de préciser que les plateformes (**Amazon KDP, Apple Books, Kobo, IngramSpark**) et les bibliothèques affichent les métadonnées d'accessibilité (W3C Display Guide 2.1 / ONIX 196) et améliorent la découvrabilité des titres conformes.
2. **Cibles soumises à obligation légale** :
   - **PME et maisons d'édition ≥ 10 salariés** (UE-27 + éditeurs US/UK/CA commercialisant en UE) : obligation active sur les nouveautés depuis le **28 juin 2025**, avec régime transitoire backlist jusqu'au **28 juin 2030**. Sanctions maximales publiées : jusqu'à **7 500 € par titre** en France (Arcom), **100 000 €** en Allemagne (BFSG), et jusqu'à **915 000 €** en Suède (où l'obligation spécifique aux livres numériques entre en vigueur le **1er janvier 2027**).
   - **Prestataires / studios EPUB** travaillant pour ces éditeurs.
   - **Presses universitaires et bibliothèques adaptées** (éligibles au **tarif solidaire 0 €** pour les structures à but non lucratif œuvrant pour les publics empêchés de lire).
3. **Limites techniques assumées** : ClairEPUB est un atelier **100 % local (0 octet envoyé sur un serveur)** et **100 % déterministe (0 IA générative)**. Il distingue toujours **(a)** les contrôles automatisés / réparations mécaniques et **(b)** les vérifications humaines obligatoires (pertinence des textes alternatifs, ordre de lecture au lecteur d'écran). Il complète — sans les remplacer — `EPUBCheck`, `Ace by DAISY` et un test dans **Thorium Reader / NVDA / VoiceOver**, et ne délivre pas de certification juridique.
4. **Périmètre v1 assumé** : la réparation automatique cible les **EPUB 3 reflowables** ; les **EPUB 2** et **EPUB Fixed-Layout (`pre-paginated`)** sont détectés automatiquement et ouverts en mode lecture seule honnête (audit + fiche Display Guide 2.1 + ONIX 196 actifs).

---

## 1. Feuille de route pragmatique — Semaines 1 à 4

### Semaine 1 — Durcissement v1 & mise en ligne à 0 €
- [ ] Vérifier le pipeline complet en local (`npm run typecheck && npm test && npm run build && npm run test:e2e`) et déployer sur **Cloudflare Workers Static Assets** (`npx wrangler deploy` → `clairepub.workers.dev`).
- [ ] Passer **15 EPUB réels variés** (Project Gutenberg, Standard Ebooks, exports Word, LibreOffice, Calibre, InDesign) dans ClairEPUB, puis vérifier chaque `*-accessible.epub` exporté avec `EPUBCheck`, `Ace by DAISY` et **Thorium Reader**.
- [ ] Générer la paire de clés Ed25519 de production (`scripts/keygen-license.mjs`), ouvrir le compte **Creem** (0 € fixe), publier les mentions légales EI/SIRET et le bouton de rétractation en ligne sur `/legal/` et `/en/legal/`, et activer une **Plateforme Agréée (PA) gratuite** (Indy / Abby / Tiime).

### Semaine 2 — Validation terrain auprès de 5 à 10 pilotes réels
- [ ] Contacter individuellement (e-mails courts ci-dessous, zéro relance insistante — 1 seule relance polie à J+7 maximum) :
  - **4 maisons d'édition PME FR ≥ 10 salariés** (annuaires SRL : ALCA, Mobilis, ARL, Normandie Livre & Lecture, FEDEI) ;
  - **2 prestataires / studios EPUB freelance FR** ;
  - **2 éditeurs anglophones ou suédois** (échéance livres numériques Suède au **1er janvier 2027**, forums/communautés pros MobileRead, ALLi) ;
  - **1 presse universitaire ou bibliothèque adaptée** (accès solidaire 0 €).
- [ ] Réaliser le **protocole pilote en 15 minutes** (§3) sur 2 EPUB réels par pilote (1 nouveauté + 1 titre backlist).
- [ ] **Critère de validation** : ≥ 4 pilotes confirment un gain **≥ 45 min/titre** avec 0 erreur `EPUBCheck` supplémentaire et expriment une intention d'achat sur la licence Indépendant (39 € TTC) ou Éditeur/Studio (99 € TTC).

### Semaine 3 — Correctifs rapides Antigravity & domaine autofinancé
- [ ] Convertir chaque cas limite XML/CSS/OPF remonté par les pilotes en cas de test dédié dans `tests/unit/corpus.test.ts` + correctif déterministe via Antigravity (15–30 min/cas).
- [ ] Dès la **1re vente encaissée** : acheter le nom de domaine propre au prix coûtant sur **Cloudflare Registrar** (~10 €/an, ex. `clairepub.eu` ou `.com`) + activer **Cloudflare Email Routing** gratuit (`contact@...`), et préparer si souhaité l'ajout de **Paddle** (hors UE = 0 DES mensuelle).

### Semaine 4 — Distribution organique autonome (0 € pub, 0 personal branding)
- [ ] Vérifier l'indexation et les métadonnées (`sitemap.xml`, `robots.txt`, balises `hreflang` FR/EN) des 3 entrées statiques ultra-légères :
  - `/verificateur-epub-eaa/` & `/en/epub-accessibility-checker/`
  - `/onix-196/` & `/en/onix-196/` (utilisable immédiatement sans charger d'EPUB)
  - `/legal/` & `/en/legal/`
- [ ] Soumettre les fiches gratuites prêtes à copier (§4) sur **InclusivePublishing.org / DAISY**, la communauté **EDRLab / Qualebook**, les **SRL** et **AlternativeTo**.
- [ ] Activer le workflow GitHub Actions de monitoring HTTP 200 + Dependabot et passer en **routine de croisière < 45–60 min/semaine** (`docs/OPERATIONS_RUNBOOK.md`).

---

## 2. Quatre modèles d'e-mails courts & respectueux (prêts à envoyer)

> **Règle d'usage** : personnaliser `[Prénom]`, `[Maison / Studio]`, `[URL ClairEPUB]` et la première phrase (référence à un titre ou catalogue réel). Aucun lien de tracking, aucune pièce jointe non sollicitée.

### Modèle 1 — PME éditrice française (≥ 10 salariés)

**Objet** : Essai 15 min — atelier EPUB 3 local (zéro upload) pour alt-text, ONIX 196 & EAA

Bonjour `[Prénom]`,

Je me permets de vous écrire au sujet de la mise en conformité EAA / Arcom de vos EPUB 3 (nouveautés et backlist) chez `[Maison d'édition]`.

J'ai développé **ClairEPUB** (`[URL ClairEPUB]`), un atelier qui tourne **100 % dans votre navigateur (0 octet envoyé sur un serveur)** : vos manuscrits inédits et fichiers sous droit d'auteur ne quittent jamais votre poste, et aucune IA générative ne réécrit vos textes.

En pratique, il complète `EPUBCheck` et `Ace by DAISY` sur trois points souvent chronophages en maison :
- audit local sur 22 règles (EPUB A11y 1.1 / WCAG 2.1 AA / Qualebook) + réparations mécaniques prévisualisées ligne par ligne ;
- **atelier Alt-Text avec export/réimport CSV** ouvrable dans Excel/LibreOffice pour faire rédiger les descriptions directement par l'auteur ou l'éditeur ;
- génération synchronisée des métadonnées `schema:*` (`content.opf`), du bloc XML **ONIX 3.0/3.1 Codelist 196**, de l'aperçu **W3C Display Guide 2.1** et d'un modèle de fiche justificative Arcom.

L'audit, l'aperçu libraire et le générateur ONIX 196 (`[URL]/onix-196/`) sont gratuits sans compte. Accepteriez-vous de tester ClairEPUB 15 minutes sur deux de vos EPUB (en local chez vous, sans rien m'envoyer) afin de me dire ce qui bloque ou manque en conditions réelles ? Je peux vous fournir une clé pilote gratuite.

Bien cordialement,  
`[Votre Prénom Nom]` — ClairEPUB  
`[contact@domaine]`

---

### Modèle 2 — Studio / prestataire EPUB freelance (FR)

**Objet** : Outil local sans upload pour accélérer vos livrables EPUB 3 (alt-text CSV + ONIX 196)

Bonjour `[Prénom]`,

Je découvre votre travail de fabrication numérique chez `[Studio / Nom]`, et je cherche le regard critique de 2–3 prestataires EPUB expérimentés.

Je viens de publier **ClairEPUB** (`[URL ClairEPUB]`), un outil **100 % client-side et déterministe** conçu pour réduire les allers-retours manuels entre `Sigil`, `Ace by DAISY` et les tableurs d'éditeurs, sans jamais téléverser un fichier client sur un cloud tiers :
- réparation mécanique non destructive avec **diff XML avant/après** (`lang`/`xml:lang`, `<title>`, mapping `epub:type` → DPUB-ARIA `role`, `<th scope>`, `landmarks`, réécriture OCF stricte `mimetype` `STORE` en 1re entrée) ;
- **aller-retour CSV UTF-8 BOM** pour confier la rédaction des textes alternatifs à l'éditeur/auteur puis les réinjecter en 1 clic dans les XHTML ;
- génération simultanée `content.opf` (`schema:*`) + **ONIX 196 XML/CSV** + fiche **W3C Display Guide 2.1** + rapport de conformité distinguant contrôles automatisés et vérifications humaines obligatoires.

Note transparente : la réparation auto v1 vise les **EPUB 3 reflowables** (les EPUB 2 et Fixed-Layout s'ouvrent en lecture seule), et l'outil complète `EPUBCheck` / `Thorium Reader` sans s'y substituer.

Auriez-vous 15 minutes pour l'éprouver sur un export InDesign ou Calibre réel et me signaler les cas limites qui vous agaceraient au quotidien ? Je vous ouvre volontiers une licence Studio pilote sans engagement.

Merci d'avance pour votre temps,  
`[Votre Prénom Nom]` — ClairEPUB  
`[contact@domaine]`

---

### Modèle 3 — English-speaking / Swedish Publisher (EU EAA & 1 Jan 2027 Sweden deadline)

**Subject**: 15-min local test — zero-upload EPUB 3 accessibility & ONIX 196 workbench

Hello `[First Name]`,

With European Accessibility Act (EAA) enforcement underway across the EU — and Sweden's e-book accessibility requirements taking effect on **1 January 2027** — I am reaching out to a small number of publishers to gather real-world feedback on a tool I built called **ClairEPUB** (`[URL ClairEPUB]`).

ClairEPUB runs **100% locally in your browser (zero bytes uploaded, works offline)** so unreleased manuscripts and copyrighted backlist files never leave your computer, and it uses **no generative AI**.

It is designed to sit alongside `EPUBCheck`, `Ace by DAISY`, and screen-reader testing in `Thorium Reader` by streamlining three repetitive steps:
- **22 deterministic checks** (EPUB Accessibility 1.1 / WCAG 2.1 AA / Qualebook) with line-by-line diff preview for safe mechanical fixes (strict OCF `mimetype` and XML namespaces preserved);
- **Visual Alt-Text Studio with UTF-8 BOM CSV roundtrip** so authors or editors can write image descriptions in Excel/LibreOffice and re-inject them cleanly into XHTML;
- **Synchronized `schema:*` (`content.opf`) + ONIX 3.0/3.1 Codelist 196 XML/CSV** and live **W3C Accessibility Metadata Display Guide 2.1** preview (also available standalone without loading an EPUB at `[URL]/en/onix-196/`).

*(Note: if your publishing house qualifies as a micro-enterprise under EU EAA rules — fewer than 10 staff and ≤ €2M turnover/balance sheet — you are legally exempt from EAA mandates, though retailers such as Apple Books, Kobo, KDP, and libraries still surface ONIX 196 / Display Guide badges.)*

Would you be open to testing ClairEPUB for 15 minutes on two of your own reflowable EPUB 3 files (locally on your machine) and sharing candid feedback? I would be glad to send a complimentary pilot key.

Best regards,  
`[Your Name]` — ClairEPUB  
`[contact@domain]`

---

### Modèle 4 — Presse universitaire / Bibliothèque adaptée (tarif solidaire 0 €)

**Objet** : Atelier local d'accessibilité EPUB 3 (zéro upload) — licence solidaire gratuite (0 €)

Bonjour `[Prénom / Équipe]`,

Je vous contacte à propos de la production et de la vérification d'EPUB 3 accessibles au sein de `[Presse universitaire / Bibliothèque / Association]`.

J'ai conçu **ClairEPUB** (`[URL ClairEPUB]`), un atelier **100 % local dans le navigateur (0 octet envoyé sur un serveur, utilisable hors-ligne, 0 cookie, 0 IA générative)** dédié à l'accessibilité EPUB 3 (WCAG 2.1 AA, EPUB A11y 1.1, Qualebook, ONIX 196 et aperçu W3C Display Guide 2.1).

Ses fonctions clés pour vos équipes et auteurs :
- diagnostic déterministe (22 règles) et réparations mécaniques vérifiées avec diff avant/après (sans altérer les namespaces XML ni la structure OCF) ;
- **atelier Alt-Text + export/réimport CSV** facilitant la collaboration directe avec les auteurs scientifiques ou relecteurs pour décrire figures et graphiques ;
- synchronisation `content.opf` (`schema:*`) ↔ **ONIX 3.0/3.1 Codelist 196** et génération d'un rapport de conformité séparant contrôles automatisés et vérifications humaines obligatoires.

ClairEPUB propose un **tarif solidaire à 0 € (licence hors-ligne complète, sans limite de durée)** pour les associations œuvrant pour les personnes empêchées de lire, les bibliothèques adaptées et les initiatives publiques d'édition accessible.

Si cet outil peut être utile à votre équipe, je peux vous générer immédiatement une licence solidaire 5 postes sur simple réponse à ce message — et vos retours de terrain sur des ouvrages complexes (notes, tableaux, schémas) seraient précieux.

Bien cordialement,  
`[Votre Prénom Nom]` — ClairEPUB  
`[contact@domaine]`

---

## 3. Protocole d'essai pilote en 15 minutes

### Préparation (avant la session)
- Le pilote choisit **2 fichiers `.epub` réels** sur son propre ordinateur (rien n'est envoyé par e-mail) :
  1. **1 nouveauté EPUB 3 reflowable** récente (ex. export InDesign, Calibre, Word ou chaîne interne) ;
  2. **1 titre backlist** typique (images sans alt, métadonnées incomplètes, sauts de titres ou `epub:type` non mappés).
- Outils de contrôle croisé installés côté pilote (ou côté testeur) : **`EPUBCheck`** (dernière version 5.x) et **`Thorium Reader`** (optionnel : **`Ace by DAISY`**).
- Ouvrir l'onglet *Réseau (Network)* des DevTools si le pilote souhaite vérifier visuellement la promesse **« 0 requête sortante »**.

### Déroulé chronométré (15 minutes)

| Étape | Durée | Action concrète | Mesure à noter |
|---|:-:|---|---|
| **1. Import & Audit** | **2 min** | Charger l'EPUB n°1 dans ClairEPUB. Vérifier la détection de version/layout et lire les 22 règles (erreurs vs avertissements vs réussites). | Temps de chargement, score initial, faux positifs éventuels. |
| **2. Réparations mécaniques + Diff** | **3 min** | Inspecter le diff avant/après (langue, `<title>`, DPUB-ARIA `role`, `<th scope>`, `landmarks`, `mimetype`), appliquer les corrections 1-clic. | Nombre d'anomalies mécaniques passées à 0 ; clarté du diff. |
| **3. Atelier Alt-Text & CSV** | **3 min** | Vérifier l'affichage des miniatures + contexte avant/après, exporter le CSV UTF-8 BOM, ouvrir dans Excel/LibreOffice, remplir 2 descriptions + 1 décorative, réimporter. | Encodage accents OK dans Excel ? Réinjection 100 % exacte ? |
| **4. Métadonnées OPF + ONIX 196 + Display Guide** | **3 min** | Compléter le formulaire guidé, vérifier l'aperçu W3C Display Guide 2.1 FR/EN, injecter dans `content.opf` et copier le bloc XML ONIX 196. | Correspondance avec la fiche distributeur (Dilicom / ONIX). |
| **5. Export & Contrôle croisé externe** | **4 min** | Exporter `<titre>-accessible.epub` + rapport HTML/MD + fiche Arcom/EAA. Passer le fichier exporté dans **`EPUBCheck`** puis l'ouvrir dans **`Thorium Reader`** (vérifier TDM, navigation clavier, panneau d'informations d'accessibilité). Répéter un passage rapide sur l'EPUB n°2. | **0 erreur introduite par ClairEPUB** dans `EPUBCheck` ? Affichage correct dans `Thorium Reader` ? |

### 5 questions de retour qualitatif (à noter en 3 minutes à la fin)

1. **Gain de temps réel** : par rapport à votre méthode actuelle (`Sigil` / `Ace` / XML manuel / prestataire), combien de minutes estimez-vous gagner par titre (nouveauté vs backlist) ?
2. **Friction ou manque bloquant** : quelle étape vous a fait hésiter, ralenti, ou a produit un résultat inattendu sur vos vrais fichiers ?
3. **Fiabilité `EPUBCheck` / `Thorium`** : le fichier exporté est-il immédiatement exploitable dans votre chaîne de diffusion (distributeur, libraires, Dilicom/ONIX) ?
4. **Module le plus utile** : si vous ne deviez garder qu'un seul des 4 modules (Audit + Diff mécanique / Atelier Alt-Text CSV / Synchro OPF↔ONIX 196 + Display Guide / Fiche Arcom & Rapport), lequel vous ferait revenir ?
5. **Justesse du prix** : à **39 € TTC** (paiement unique Indépendant, 1 poste) ou **99 € TTC** (paiement unique Éditeur/Studio, 5 postes, sans abonnement), achèteriez-vous l'outil pour votre production courante — et sinon, qu'est-ce qui manquerait pour que ce soit un « oui » franc ?

---

## 4. Checklist des annuaires gratuits & fiches prêtes à copier

### Checklist de soumission (Semaine 4 — 0 €)

- [ ] **InclusivePublishing.org / DAISY Consortium** (rubrique *Tools & Services* / newsletter communautaire)
- [ ] **EDRLab / communauté Qualebook** (retour d'implémentation des règles Qualebook CC BY-SA + compatibilité Thorium Reader)
- [ ] **Structures Régionales du Livre (SRL) & fédérations** : ALCA Nouvelle-Aquitaine, Mobilis Pays de la Loire, ARL Provence-Alpes-Côte d'Azur, Normandie Livre & Lecture, Auvergne-Rhône-Alpes Livre et Lecture, FEDEI (fédération des éditeurs indépendants)
- [ ] **AlternativeTo** (catégorie *eBook Tools / Accessibility*, alternatives à Origami, PaperbackKit, Ace by DAISY / Sigil)

---

### Fiche 1 — InclusivePublishing.org / DAISY Consortium (EN)

- **Name**: ClairEPUB
- **URL**: `[https://votre-domaine]` (Standalone ONIX 196 & Display Guide tool: `[https://votre-domaine/en/onix-196/]`)
- **Category**: EPUB 3 Accessibility Remediation, Alt-Text Workflow & Metadata (ONIX Codelist 196 / Schema.org)
- **Pricing**: Free core workbench (22-rule audit, diff preview, W3C Display Guide 2.1 preview, standalone Schema.org + ONIX 196 generator); one-time offline licenses (€39 Indie / €99 Studio 5 seats); **€0 solidarity license for visual disability nonprofits and adapted libraries**.
- **Short description (ready to paste)**:
  > ClairEPUB is a 100% local-first, zero-upload browser workbench for reflowable EPUB 3 accessibility under W3C EPUB Accessibility 1.1, WCAG 2.1 AA, and the European Accessibility Act (EAA). Everything runs client-side with zero generative AI and zero server storage, keeping unreleased manuscripts strictly on the user's machine. It complements `EPUBCheck`, `Ace by DAISY`, and `Thorium Reader` by combining: (1) 22 deterministic audit checks with line-by-line mechanical fix diffs preserving strict OCF/XML structure; (2) a visual Alt-Text Studio with UTF-8 BOM CSV roundtrip for authors; (3) live `content.opf` (`schema:*`) ↔ ONIX 3.0/3.1 Codelist 196 XML/CSV generation and W3C Accessibility Metadata Display Guide 2.1 preview (FR/EN); and (4) printable compliance reports clearly separating automated checks from mandatory human verifications.

---

### Fiche 2 — EDRLab / Communauté Qualebook (FR / EN)

- **Objet / Titre** : ClairEPUB — Atelier navigateur 100 % local intégrant les contrôles d'accessibilité & sobriété Qualebook, Alt-Text CSV et ONIX 196
- **Description FR (prête à copier)** :
  > ClairEPUB (`[https://votre-domaine]`) est un atelier web ultra-sobre (< 100 Ko gzippé, 0 tracker, fonctionne hors-ligne en PWA) dédié à l'audit et à la remédiation locale d'EPUB 3 reflowables. Les manuscrits ne quittent jamais le poste de l'utilisateur (0 octet envoyé sur un serveur). L'outil intègre 22 contrôles déterministes inspirés d'EPUB Accessibility 1.1, WCAG 2.1 AA et du référentiel ouvert Qualebook (incluant contrastes CSS et sobriété poids/images), des réparations mécaniques avec diff avant/après (préservation stricte OCF `mimetype` `STORE` et XML `xmlns:epub`), un atelier Alt-Text avec aller-retour CSV auteur, la synchronisation `content.opf` ↔ ONIX 3.0/3.1 Codelist 196 avec aperçu W3C Display Guide 2.1, et un export vérifiable dans `EPUBCheck` et `Thorium Reader`. L'audit, l'aperçu Display Guide et le générateur ONIX 196 (`/onix-196/`) sont gratuits sans compte ; un tarif solidaire à 0 € est ouvert aux associations handicap visuel et bibliothèques adaptées.

---

### Fiche 3 — Structures Régionales du Livre (SRL : ALCA, Mobilis, ARL, FEDEI) (FR)

- **Titre** : ClairEPUB — Outil local et gratuit d'audit EPUB 3, métadonnées ONIX 196 et atelier Alt-Text pour maisons d'édition (EAA / Arcom)
- **Description FR (prête à copier)** :
  > À destination des éditeurs numériques, chargés de fabrication et studios EPUB préparant la conformité européenne à l'accessibilité (EAA / Arcom), **ClairEPUB** (`[https://votre-domaine]`) est un atelier web bilingue FR/EN fonctionnant **100 % localement dans le navigateur** (aucun fichier envoyé sur un serveur, compatible hors-ligne, aucune IA générative).
  > - **Gratuit à vie, sans compte** : audit complet sur 22 règles (OCF, langue, titres, ARIA, images, tableaux, métadonnées, contrastes, sobriété), aperçu de la fiche libraire **W3C Display Guide 2.1**, et générateur autonome **Schema.org OPF + ONIX 196** (`/onix-196/`).
  > - **Licence unique sans abonnement** (39 € TTC Indépendant / 99 € TTC Éditeur 5 postes ; **0 € solidaire** pour structures adaptées) : export EPUB 3 réparé (diff avant/après), atelier Alt-Text avec aller-retour CSV Excel/LibreOffice pour les auteurs, rapport de conformité et fiche justificative Arcom imprimables.
  > - *Rappel réglementaire transparent* : les micro-entreprises (< 10 salariés et CA/bilan ≤ 2 M€) sont légalement exemptées de l'EAA, mais peuvent utiliser gratuitement les outils d'audit et de métadonnées libraires.

---

### Fiche 4 — AlternativeTo (EN)

- **App Name**: ClairEPUB
- **Website**: `[https://votre-domaine]`
- **Platforms**: Web (PWA / Offline browser app — Windows, macOS, Linux)
- **License Model**: Freemium (One-time purchase — no subscription; €0 solidarity tier for nonprofits)
- **Tags**: `epub`, `accessibility`, `eaa`, `wcag`, `onix-196`, `local-first`, `privacy`, `ebook-publishing`, `alt-text`
- **Alternative to**: Origami (EPUB accessibility), PaperbackKit, manual Sigil + Ace by DAISY workflows
- **Description (ready to paste)**:
  > Local-first, zero-upload browser workbench for EPUB 3 accessibility (EAA, W3C EPUB Accessibility 1.1, WCAG 2.1 AA, ONIX 3.0/3.1 Codelist 196). Unlike cloud checkers that require uploading unpublished manuscripts or recurring SaaS subscriptions, ClairEPUB processes EPUB archives entirely in browser memory (offline-capable PWA, ~82 KiB gzipped, zero trackers, zero generative AI). Includes 22 deterministic checks, safe 1-click mechanical fixes with line-by-line XML diff, an Alt-Text Studio with Excel/LibreOffice CSV roundtrip, live Schema.org OPF ↔ ONIX 196 XML/CSV generation, W3C Display Guide 2.1 preview, and printable compliance reports. Core audit and standalone ONIX 196 tools are free forever with no account; full export uses an offline one-time Ed25519 license.
