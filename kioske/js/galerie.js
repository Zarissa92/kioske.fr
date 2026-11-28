// Branche les flèches d'une galerie : défilement continu au survol, saut de 250 px au clic.
// Sert à toutes les galeries : accueil, catégories de l'accueil, panneaux.
// Le premier geste sur une galerie (flèche, doigt, molette, clavier) charge le reste de ses cartes (completerGalerie).
function brancherGalerie(slider) {
        const galerie = slider.querySelector(".galerie");
        const gauche = slider.querySelector(".galerie-arrow-left");
        const droite = slider.querySelector(".galerie-arrow-right");

        if (!galerie) return;

        const completer = () => completerGalerie(galerie);
        ["wheel", "touchstart", "pointerdown", "keydown", "focusin"].forEach(evenement =>
            galerie.addEventListener(evenement, completer, { passive: true }));
        brancherMolette(galerie);

        if (!gauche || !droite) return;

        let direction = 0;
        let animationId = null;
        let lastTime = 0;
        let position = 0;          // position exacte (avec les fractions de pixel, que scrollLeft peut arrondir)
        const vitesse = 420; // pixels par seconde

        // Déplacement instantané à chaque image : un défilement « smooth » relancé à chaque image (scroll-behavior
        // de .galerie) n'avance presque pas dans Chromium, et l'aimantage ramènerait la galerie sur sa colonne.
        // La classe galerie-anime coupe les deux pendant le survol (style_default.css).
        function animation(time) {
            if (direction === 0) return;

            if (lastTime) {
                const delta = Math.min(time - lastTime, 50);
                const pas = direction * vitesse * delta / 1000;
                const avant = galerie.scrollLeft;
                boucler(galerie, pas);   // galerie en boucle : le saut d'un tour se fait avant de bouger
                if (galerie.scrollLeft !== avant) position = galerie.scrollLeft;   // saut d'un tour
                position = Math.max(0, position + pas);
                galerie.scrollTo({ left: position, behavior: "instant" });
            } else {
                position = galerie.scrollLeft;
            }

            lastTime = time;
            animationId = requestAnimationFrame(animation);
        }

        function arreter() {
            direction = 0;
            lastTime = 0;
            galerie.classList.remove("galerie-anime");

            if (animationId !== null) {
                cancelAnimationFrame(animationId);
                animationId = null;
            }
        }

        function demarrer(sens) {
            arreter();
            completer();

            if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
                return;
            }

            direction = sens;
            galerie.classList.add("galerie-anime");
            animationId = requestAnimationFrame(animation);
        }

        gauche.addEventListener("mouseenter", () => demarrer(-1));
        droite.addEventListener("mouseenter", () => demarrer(1));

        gauche.addEventListener("mouseleave", arreter);
        droite.addEventListener("mouseleave", arreter);

        gauche.addEventListener("click", () => {
            arreter();
            completer();
            boucler(galerie, -250);
            galerie.scrollBy({ left: -250, behavior: "smooth" });
        });

        droite.addEventListener("click", () => {
            arreter();
            completer();
            boucler(galerie, 250);
            galerie.scrollBy({ left: 250, behavior: "smooth" });
        });

        window.addEventListener("blur", arreter);
}

// ----- Molette de la souris -----
// Une galerie défile de côté ; la molette verticale d'une souris d'ordinateur la fait donc défiler, comme Maj +
// molette. Restent au navigateur : un geste déjà horizontal (pavé tactile, Maj), le zoom (Ctrl), une galerie qui
// n'a rien à défiler, et la molette vers le haut au début de la galerie (la page remonte).
// Chaque cran pousse une cible ; la galerie la rejoint en quelques images (déplacements instantanés : pas de
// « smooth » relancé à chaque cran). Pendant ce temps, la classe galerie-anime coupe l'aimantage (téléphone, fenêtre
// étroite), qui ramènerait les petits pas sur la colonne d'avant. « Réduire les animations » : saut direct.
const PIXELS_PAR_LIGNE = 40;
// Début de la galerie : position où la première carte est au bord (sa colonne d'aimantage). La marge intérieure
// reste avant elle : avec l'aimantage, la galerie revient toujours là, et non à 0.
function debutGalerie(galerie) {
    const premiere = [...galerie.querySelectorAll(ORIGINALES)].find(visible);
    if (!premiere) return 0;
    const bord = galerie.getBoundingClientRect().left + galerie.clientLeft;
    return Math.max(0, premiere.getBoundingClientRect().left - bord + galerie.scrollLeft);
}
function brancherMolette(galerie) {
    let cible = null;
    let image = null;

    function avancer() {
        const reste = cible - galerie.scrollLeft;
        if (Math.abs(reste) < 1) {
            galerie.scrollTo({ left: cible, behavior: "instant" });
            cible = null;
            image = null;
            galerie.classList.remove("galerie-anime");
            return;
        }
        const avant = galerie.scrollLeft;
        // Au moins un pixel par image : scrollLeft peut être arrondi, une fraction ne ferait jamais avancer
        galerie.scrollTo({ left: avant + Math.sign(reste) * Math.max(1, Math.abs(reste) * 0.3), behavior: "instant" });
        if (galerie.scrollLeft === avant) { cible = galerie.scrollLeft; }   // bloquée (bord) : on s'arrête là
        image = requestAnimationFrame(avancer);
    }

    galerie.addEventListener("wheel", (e) => {
        if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
        if (galerie.scrollWidth <= galerie.clientWidth) return;
        const debut = debutGalerie(galerie);
        if (e.deltaY < 0 && (cible ?? galerie.scrollLeft) <= debut + 1) return;
        e.preventDefault();
        const unite = e.deltaMode === 1 ? PIXELS_PAR_LIGNE : e.deltaMode === 2 ? galerie.clientWidth : 1;
        const ecart = e.deltaY * unite;
        const avant = galerie.scrollLeft;
        boucler(galerie, (cible ?? avant) - avant + ecart);   // saut d'un tour avant d'aller trop loin
        const saut = galerie.scrollLeft - avant;
        const max = galerie.scrollWidth - galerie.clientWidth;
        cible = Math.min(max, Math.max(debut, (cible ?? avant) + saut + ecart));
        galerie.classList.add("galerie-anime");
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            galerie.scrollTo({ left: cible, behavior: "instant" });
            cible = null;
            galerie.classList.remove("galerie-anime");
        } else if (image === null) {
            image = requestAnimationFrame(avancer);
        }
    }, { passive: false });
}

// ----- Défilement infini vers la droite (toutes les galeries) -----
// Après les cartes d'origine, une copie des COPIES premières. Quand on sort des cartes d'origine vers la droite, on
// revient d'un tour (même image à l'écran), sans que ça se voie. Vers la gauche, la galerie s'arrête au début : pas
// de copies avant, pas de saut. Retour à l'accueil : remettreGaleriesAuDebut().
// Copier seulement les bouts (et non toute la galerie) tient avec une semaine d'articles (un millier de cartes).
// Les copies sont cachées aux lecteurs d'écran et sautées au clavier ; un clic sur une copie ouvre la même carte.
// Téléphone (grille de 2 rangées) : une case vide (.galerie-vide) complète un nombre impair de cartes, et les copies
// d'avant ont la même parité que les cartes d'origine, pour que les colonnes tombent juste.
// Une galerie trop petite pour remplir l'écran ne boucle pas.
const CLASSE_COPIE = "galerie-copie";
const COPIES = 40;
const MIN_CARTES_BOUCLE = 8;
// Galeries présentes au chargement ; celles des panneaux sont branchées à leur création (accueil_panneaux.js)
const GALERIES_EN_BOUCLE = ".galerie-principale .galerie, .galerie-plus-lus .galerie, .galerie-slider-bloc .galerie";
// Une carte est un .galerie-carte-wrapper (accueil) ou directement un lien .galerie-carte (catégories, panneaux)
const ORIGINALES = ":scope > :is(.galerie-carte-wrapper, .galerie-carte):not(.galerie-copie)";
const visible = (el) => el.style.display !== "none";

function copierCarte(carte, classe) {
    const copie = carte.cloneNode(true);
    copie.classList.add(CLASSE_COPIE, classe);
    copie.setAttribute("aria-hidden", "true");
    if (copie.matches("a, button")) copie.setAttribute("tabindex", "-1");
    copie.querySelectorAll("a, button").forEach(el => el.setAttribute("tabindex", "-1"));
    return copie;
}

function caseVide() {
    const vide = document.createElement("div");
    vide.className = "galerie-carte-wrapper galerie-copie galerie-vide";
    vide.setAttribute("aria-hidden", "true");
    return vide;
}

function retirerCopies(galerie) {
    galerie.querySelectorAll(":scope > .galerie-copie").forEach(c => c.remove());
}

// Positions, en pixels de défilement : début des cartes d'origine (0 : rien avant) et largeur d'un tour (les cartes
// d'origine). null si la galerie est cachée ou ne boucle pas.
function mesures(galerie) {
    if (galerie.dataset.actif !== "1" || !galerie.clientWidth) return null;
    const origine = galerie.firstElementChild;
    const premiere = [...galerie.querySelectorAll(ORIGINALES)].find(visible);
    const apres = galerie.querySelector(":scope > .galerie-copie-apres");
    if (!origine || !premiere || !apres) return null;
    const debut = premiere.offsetLeft - origine.offsetLeft;
    const tour = apres.offsetLeft - premiere.offsetLeft;
    if (debut < 0 || tour <= 0) return null;
    return { debut, tour };
}

// Position dans les cartes d'origine (entre 0 et un tour), pour la retrouver après une reconstruction
function positionRelative(galerie) {
    const m = mesures(galerie);
    if (!m) return null;
    return (((galerie.scrollLeft - m.debut) % m.tour) + m.tour) % m.tour;
}

function construireBoucle(galerie) {
    // Position à retrouver : celle d'avant un chargement (completerGalerie) ou la position actuelle
    const position = galerie.positionAGarder ?? (galerie.dataset.centree === "1" ? positionRelative(galerie) : null);
    delete galerie.positionAGarder;
    retirerCopies(galerie);
    galerie.dataset.actif = "0";
    galerie.dataset.centree = "0";
    const visibles = [...galerie.querySelectorAll(ORIGINALES)].filter(visible);
    const n = visibles.length;
    if (n < MIN_CARTES_BOUCLE) return;
    // Téléphone (2 rangées) : nombre impair de cartes, une case vide la suit pour que les copies tombent dans la
    // même colonne que les cartes d'origine
    if (n % 2 === 1) galerie.appendChild(caseVide());
    const apres = document.createDocumentFragment();
    visibles.slice(0, Math.min(n, COPIES)).forEach(c => apres.appendChild(copierCarte(c, "galerie-copie-apres")));
    galerie.appendChild(apres);
    galerie.dataset.actif = "1";
    if (position !== null) placer(galerie, position);
    else centrer(galerie);
}

// Départ au début des cartes d'origine. Une galerie cachée (panneau fermé, galerie masquée) n'a pas encore de
// largeur : elle sera centrée quand elle deviendra visible (ResizeObserver, brancherBoucle). Visible mais trop
// petite pour remplir l'écran : pas de boucle (les copies sont retirées).
function centrer(galerie) {
    placer(galerie, 0);
}

function placer(galerie, position) {
    if (galerie.dataset.actif !== "1") return;
    if (!galerie.clientWidth) { galerie.dataset.centree = "0"; return; }
    const m = mesures(galerie);
    if (!m || m.tour < galerie.clientWidth) {
        retirerCopies(galerie);
        galerie.dataset.actif = "0";
        galerie.dataset.centree = "1";   // mesurée : rien à refaire tant que les cartes ne changent pas
        return;
    }
    galerie.scrollTo({ left: m.debut + Math.min(Math.max(position, 0), m.tour - 1), behavior: "instant" });
    galerie.dataset.centree = "1";
}

// Déplacement instantané, pour que le retour d'un tour ne se voie pas. « instant » annule aussi un défilement
// « smooth » en cours (clic sur une flèche) : sans ça, Firefox le laisse finir et ramène la galerie au bord.
function decaler(galerie, ecart) {
    galerie.scrollTo({ left: galerie.scrollLeft + ecart, behavior: "instant" });
}

// Avant un déplacement de `ecart` vers la droite (flèche, survol) : si l'arrivée sortirait des cartes d'origine,
// on saute d'un tour d'abord. Le saut ne tombe ainsi jamais au milieu d'une animation (Firefox la laissait finir).
// Vers la gauche, rien à faire : la galerie s'arrête au début.
function boucler(galerie, ecart) {
    const m = mesures(galerie);
    if (!m) return;
    if (galerie.scrollLeft + ecart >= m.debut + m.tour) decaler(galerie, -m.tour);
}

function brancherBoucle(galerie) {
    if (galerie.dataset.boucle === "1") return;   // déjà branchée
    galerie.dataset.boucle = "1";
    construireBoucle(galerie);
    if (typeof ResizeObserver === "function") {
        new ResizeObserver(() => { if (galerie.dataset.centree !== "1") construireBoucle(galerie); }).observe(galerie);
    }
    // Filet de sécurité pour le doigt et la molette : saut d'un tour dès qu'on sort des cartes d'origine vers la
    // droite (le doigt ne doit jamais atteindre le bout des copies, où il n'y a plus rien à défiler).
    galerie.addEventListener("scroll", () => {
        const m = mesures(galerie);
        if (m && galerie.scrollLeft >= m.debut + m.tour) decaler(galerie, -m.tour);
    }, { passive: true });
}

// Appelée quand les cartes visibles changent (filtrerGaleriePrincipale, appliquerMasquesAccueil)
function rafraichirBoucleGalerie() {
    document.querySelectorAll('.galerie[data-boucle="1"]').forEach(construireBoucle);
}

// Retour à l'accueil : chaque galerie revient à son état initial (début des cartes, boucle reconstruite)
function remettreGaleriesAuDebut() {
    document.querySelectorAll('.galerie[data-boucle="1"]').forEach(galerie => {
        galerie.positionAGarder = 0;
        construireBoucle(galerie);
    });
}

// ----- Chargement au défilement -----
// Les galeries de l'accueil n'ont dans la page que leurs premières cartes (rendu.py, CARTES_DANS_LA_PAGE) ; leur
// liste complète (la semaine) est dans /donnees-accueil.json, clé « galeries » (chargerDonneesAccueil,
// donnees_accueil.js). Une galerie de panneau a déjà ses articles : ceux qui restent sont dans
// galerie.resteACharger, avec galerie.creerCarte pour les afficher (accueil_panneaux.js).
const PREMIERES_CARTES = 12;   // même nombre que CARTES_DANS_LA_PAGE (rendu.py)
const JOURS_GALERIES = 7;      // même durée que JOURS_GALERIES (rendu.py)

// Carte d'une galerie de l'accueil, comme le HTML de rendu.py : [identifiant, titre, image, adresse, source]
function creerCarteGalerie(galerie, [id, titre, image, adresse, source]) {
    const lien = document.createElement("a");
    lien.className = "galerie-carte";
    lien.href = adresse;
    lien.title = titre;
    if (image) {
        const img = document.createElement("img");
        img.src = image;
        img.alt = titre;
        img.loading = "lazy";
        img.referrerPolicy = "no-referrer";
        img.setAttribute("data-repli", galerie.dataset.repli || "carte");   // images_repli.js
        const legende = document.createElement("div");
        legende.className = "galerie-carte-titre";
        legende.textContent = titre;
        lien.append(img, legende);
    } else {
        const texte = document.createElement("span");
        texte.className = "galerie-carte-texte";
        texte.textContent = titre;
        lien.appendChild(texte);
        lien.classList.add("galerie-carte-sans-image");
    }
    if (galerie.dataset.cartes !== "enveloppe") {
        lien.dataset.source = source;
        lien.dataset.id = id;
        return lien;
    }
    const enveloppe = document.createElement("div");
    enveloppe.className = "galerie-carte-wrapper";
    enveloppe.dataset.source = source;
    enveloppe.dataset.id = id;
    enveloppe.appendChild(lien);
    if (Array.isArray(window.topJour) && window.topJour.includes(id)) enveloppe.dataset.top = "1";
    decorerCarte(enveloppe);   // bouton « Récupérer » ou carte mythique (mythiques.js)
    return enveloppe;
}

// Un article de la semaine ? (date au format jj/mm/aaaa, comme dans les données du site)
function dansLaSemaine(date) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(date || ""));
    if (!m) return false;
    const jour = new Date(+m[3], +m[2] - 1, +m[1]);
    const limite = new Date();
    limite.setHours(0, 0, 0, 0);
    limite.setDate(limite.getDate() - JOURS_GALERIES);
    return jour >= limite;
}

async function completerGalerie(galerie) {
    if (galerie.dataset.complete) return;   // « en-cours » ou « 1 »
    galerie.dataset.complete = "en-cours";
    let nouvelles = [];
    if (Array.isArray(galerie.resteACharger)) {
        nouvelles = galerie.resteACharger.map(article => galerie.creerCarte(article));
        galerie.resteACharger = [];
    } else if (galerie.dataset.liste && typeof chargerDonneesAccueil === "function") {
        try {
            await chargerDonneesAccueil();
        } catch (erreur) {
            delete galerie.dataset.complete;   // réseau : on réessaiera au prochain geste
            return;
        }
        const donnees = window.galeriesData;
        if (donnees && donnees.listes && donnees.cartes) {
            const deja = new Set([...galerie.querySelectorAll(ORIGINALES)].map(c => c.dataset.id));
            nouvelles = (donnees.listes[galerie.dataset.liste] || [])
                .filter(id => !deja.has(id) && donnees.cartes[id])
                .map(id => creerCarteGalerie(galerie, [id, ...donnees.cartes[id]]));
        }
    }
    galerie.dataset.complete = "1";
    if (!nouvelles.length) return;
    // Les nouvelles cartes viennent après les cartes d'origine : copies retirées, position gardée
    if (galerie.dataset.boucle === "1") galerie.positionAGarder = positionRelative(galerie);
    retirerCopies(galerie);
    const fragment = document.createDocumentFragment();
    nouvelles.forEach(carte => fragment.appendChild(carte));
    galerie.appendChild(fragment);
    if (typeof galerie.apresChargement === "function") galerie.apresChargement();
    if (typeof updateCartesFavorites === "function") updateCartesFavorites();
    // Accueil : sources cochées et catégories masquées s'appliquent aussi aux nouvelles cartes (les boucles sont
    // refaites par appliquerMasquesAccueil) ; ailleurs, seulement la boucle de cette galerie.
    if (galerie.dataset.liste && typeof appliquerFiltreAccueil === "function") appliquerFiltreAccueil();
    else if (galerie.dataset.boucle === "1") construireBoucle(galerie);
}

document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(".galerie-slider").forEach(brancherGalerie);
    document.querySelectorAll(GALERIES_EN_BOUCLE).forEach(brancherBoucle);
});
