/* Happy Dog Saint-Tropez · l'espace privé de Vanessa (/espace/) · Sud Web Project · 01/12/2026
   Vanessa y gère son pop-up « Et vous ? », lit ses réponses, fait ses tirages et ses réglages, avec SON mot de passe.
   Derrière : le même script Google que le pop-up (outils/popup-google/Code.gs, partie 5), qui vérifie le mot de passe
   et chaque demande. Ici, rien de secret : seulement l'adresse publique du script.
   - ESPACE_SCRIPT vide = DÉMONSTRATION (aperçu, site local) : données fictives en mémoire, rien n'est enregistré.
     Le jour J, outils/production.cjs y met l'adresse du tableau définitif (la même que POPUP_SCRIPT).
   - Tout ce que les visiteurs ont écrit est affiché avec textContent (jamais innerHTML).
   - La session (un jeton, jamais le mot de passe) vit dans cet onglet seulement ; déconnexion après 30 min sans activité. */
(function () {
  'use strict';

  var ESPACE_SCRIPT = ''; // adresse « …/exec » du script Google de Vanessa (vide = démonstration)
  var INACTIVITE_MS = 30 * 60 * 1000;
  var CLE = 'hd-espace-jeton';

  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  var jeton = sessionStorage.getItem(CLE) || '';
  var donnees = null;
  var enEdition = null; // pop-up en cours de modification (null = nouveau)
  var minuteur;

  /* ---------- Appels au script ---------- */
  function appeler(action, extra) {
    var d = { espace: true, action: action, jeton: jeton };
    if (extra) Object.keys(extra).forEach(function (k) { d[k] = extra[k]; });
    if (!ESPACE_SCRIPT) return new Promise(function (ok) { setTimeout(function () { ok(demo(d)); }, 250); });
    return fetch(ESPACE_SCRIPT, { method: 'POST', body: JSON.stringify(d), cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, erreur: 'reseau' }; });
  }

  var MESSAGES = {
    motdepasse: 'Mot de passe incorrect.',
    bloque: 'Trop d’essais : l’espace est bloqué 15 minutes. Si vous avez oublié votre mot de passe, écrivez à Guillaume.',
    'pas-de-mot-de-passe': 'Votre espace n’est pas encore activé : Guillaume vous enverra votre mot de passe.',
    session: 'Votre session a expiré : reconnectez-vous.',
    reseau: 'Connexion impossible pour le moment. Vérifiez votre connexion Internet et réessayez.',
    serveur: 'Un souci est survenu de notre côté. Réessayez dans un instant, ou écrivez à Guillaume.',
    champs: 'Il manque le nom ou la question.',
    choix: 'Ajoutez au moins un choix de réponse, ou cochez « Autre ».',
    dates: 'La date de fin est avant la date de début.',
    date: 'Une des dates n’est pas valide.',
    nom: 'Vous avez déjà un pop-up avec ce nom : choisissez-en un autre.',
    renommer: 'Ce pop-up a déjà des réponses : son nom ne peut plus changer (vos réponses sont rangées sous ce nom).',
    introuvable: 'Ce pop-up a changé entre-temps : la liste vient d’être rechargée.',
    adresse: 'Cette adresse e-mail ne semble pas valide.',
    court: 'Le nouveau mot de passe doit faire au moins 10 caractères.',
    installer: 'Le tableau n’est pas encore installé : écrivez à Guillaume.',
    'pas-d-adresse': 'Aucune adresse e-mail n’est encore enregistrée pour retrouver votre mot de passe : écrivez à Guillaume.',
    'trop-de-codes': 'Vous avez déjà demandé 3 codes cette heure-ci. Utilisez le dernier reçu, ou réessayez dans une heure.',
    code: 'Ce code n’est pas le bon.',
    'code-expire': 'Ce code n’est plus valable (15 minutes, 5 essais au plus) : demandez-en un nouveau.'
  };
  function texteErreur(r) {
    if (r.erreur === 'tirage') return r.message || 'Tirage impossible.';
    var m = MESSAGES[r.erreur] || MESSAGES.serveur;
    if (r.erreur === 'code' && typeof r.restants === 'number') m += ' Encore ' + r.restants + ' essai' + (r.restants > 1 ? 's' : '') + '.';
    if (r.erreur === 'motdepasse' && typeof r.restants === 'number' && r.restants <= 3) {
      m += ' Encore ' + r.restants + ' essai' + (r.restants > 1 ? 's' : '') + ' avant un blocage de 15 minutes.';
    }
    return m;
  }
  function message(nom, texte, type) {
    var z = $('[data-message="' + nom + '"]');
    if (!z) return;
    z.textContent = texte || '';
    z.classList.toggle('est-erreur', type === 'erreur');
    z.classList.toggle('est-ok', type === 'ok');
  }
  /* Réponse commune : session perdue → retour à la connexion ; sinon données mises à jour */
  function traiter(r, zone) {
    if (r.erreur === 'session') { deconnecter(MESSAGES.session); return false; }
    if (!r.ok) {
      message(zone, texteErreur(r), 'erreur');
      if (r.erreur === 'introuvable') recharger();
      return false;
    }
    if (r.donnees) { donnees = r.donnees; dessiner(); }
    return true;
  }
  function occupe(el, oui) { if (el) el.classList.toggle('est-occupe', !!oui); }

  /* ---------- Écrans ---------- */
  function ecran(nom) {
    $$('[data-ecran]').forEach(function (s) { s.hidden = s.getAttribute('data-ecran') !== nom; });
    $('[data-deconnexion]').hidden = nom === 'connexion' || nom === 'oubli';
    window.scrollTo(0, 0);
  }
  function onglet(nom) {
    $$('[data-onglet]').forEach(function (s) { s.hidden = s.getAttribute('data-onglet') !== nom; });
    $$('[data-onglet-bouton]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-onglet-bouton') === nom ? 'true' : 'false'); });
    message('global', '');
  }

  /* ---------- Connexion, session ---------- */
  $('#form-connexion').addEventListener('submit', function (e) {
    e.preventDefault();
    var form = e.currentTarget, champ = $('#mdp');
    occupe(form, true); message('connexion', '');
    appeler('connexion', { motdepasse: champ.value }).then(function (r) {
      occupe(form, false);
      if (!r.ok) { message('connexion', texteErreur(r), 'erreur'); champ.select(); return; }
      jeton = r.jeton; sessionStorage.setItem(CLE, jeton);
      champ.value = '';
      recharger(true);
    });
  });

  /* ---------- Mot de passe oublié : un code par e-mail (15 min), puis un nouveau mot de passe ---------- */
  $('[data-vers-oubli]').addEventListener('click', function () { message('oubli-code', ''); message('oubli', ''); ecran('oubli'); });
  $('[data-vers-connexion]').addEventListener('click', function () { ecran('connexion'); });
  $('[data-envoyer-code]').addEventListener('click', function (e) {
    var b = e.currentTarget;
    occupe(b, true); message('oubli-code', 'Envoi en cours…');
    appeler('oubli').then(function (r) {
      occupe(b, false);
      if (!r.ok) { message('oubli-code', texteErreur(r), 'erreur'); return; }
      message('oubli-code', 'Code envoyé à ' + r.adresse + '. Il est valable 15 minutes.' + (r.demo ? ' (Démonstration : votre code est ' + r.demo + '.)' : ''), 'ok');
      $('#o-code').focus();
    });
  });
  $('#form-oubli').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.currentTarget;
    if ($('#o-nouveau').value !== $('#o-confirmation').value) { message('oubli', 'Les deux nouveaux mots de passe sont différents.', 'erreur'); return; }
    occupe(f, true);
    appeler('reinitialiser', { code: $('#o-code').value, nouveau: $('#o-nouveau').value }).then(function (r) {
      occupe(f, false);
      if (!r.ok) { message('oubli', texteErreur(r), 'erreur'); return; }
      f.reset();
      ecran('connexion');
      message('connexion', 'Votre nouveau mot de passe est enregistré : connectez-vous avec lui.', 'ok');
      $('#mdp').focus();
    });
  });

  function recharger(premiere) {
    return appeler('lire').then(function (r) {
      if (r.erreur === 'session' || (!r.ok && premiere && !donnees)) {
        deconnecter(r.erreur === 'session' ? (premiere === 'reprise' ? '' : MESSAGES.session) : texteErreur(r));
        return;
      }
      if (!r.ok) { message('global', texteErreur(r), 'erreur'); return; }
      donnees = r.donnees;
      if (premiere) { ecran('espace'); onglet('popups'); }
      dessiner();
      relancerMinuteur();
    });
  }

  function deconnecter(raison) {
    if (jeton) appeler('deconnexion');
    jeton = ''; donnees = null; sessionStorage.removeItem(CLE);
    ecran('connexion');
    message('connexion', raison || '', raison ? 'erreur' : '');
  }
  $('[data-deconnexion]').addEventListener('click', function () { deconnecter(''); });

  function relancerMinuteur() {
    clearTimeout(minuteur);
    if (jeton) minuteur = setTimeout(function () { deconnecter('Vous avez été déconnectée après 30 minutes sans activité.'); }, INACTIVITE_MS);
  }
  ['click', 'keydown', 'touchstart'].forEach(function (t) { document.addEventListener(t, relancerMinuteur, { passive: true }); });

  $$('[data-onglet-bouton]').forEach(function (b) {
    b.addEventListener('click', function () { onglet(b.getAttribute('data-onglet-bouton')); });
  });

  /* ---------- Outils d'affichage ---------- */
  function el(tag, attrs, enfants) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'texte') n.textContent = attrs[k];
      else if (k === 'classe') n.className = attrs[k];
      else n.setAttribute(k, attrs[k]);
    });
    (enfants || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function dateFr(iso) { return iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : ''; }
  var TYPES = { question: 'Question', jeu: 'Jeu concours', offre: 'Offre du moment' };
  var BOUTONS = { question: 'Et vous ?', jeu: 'Jeu concours', offre: 'L’offre du moment' };
  var BOUTONS_EN = { question: 'And you?', jeu: 'Giveaway', offre: 'Special offer' };

  function etat(p) {
    var auj = donnees.aujourdhui;
    if (!p.affiche) return { classe: 'masque', texte: 'Masqué' };
    if (p.fin && p.fin < auj) return { classe: 'termine', texte: 'Terminé le ' + dateFr(p.fin) };
    if (p.debut && p.debut > auj) return { classe: 'programme', texte: 'Programmé à partir du ' + dateFr(p.debut) };
    if (p.nom === donnees.duJour) return { classe: 'en-ligne', texte: 'En ligne sur votre site' };
    return { classe: 'programme', texte: 'En attente : un pop-up plus haut passe avant' };
  }
  function periode(p) {
    if (p.debut && p.fin) return 'Du ' + dateFr(p.debut) + ' au ' + dateFr(p.fin);
    if (p.debut) return 'À partir du ' + dateFr(p.debut);
    if (p.fin) return 'Jusqu’au ' + dateFr(p.fin);
    return 'Sans date de fin';
  }

  function dessiner() {
    if (!donnees) return;
    // Pop-up du jour
    var jour = $('[data-jour]');
    jour.textContent = '';
    if (donnees.duJour) jour.appendChild(el('p', { style: 'margin:0' }, ['Sur votre site aujourd’hui : ', el('strong', { texte: '« ' + donnees.duJour + ' »' })]));
    else jour.appendChild(el('p', { style: 'margin:0', texte: 'Aucun pop-up en ce moment : le bouton est caché sur votre site.' }));

    // Liste des pop-ups
    var liste = $('[data-liste-popups]');
    liste.textContent = '';
    if (!donnees.popups.length) liste.appendChild(el('li', { classe: 'esp-item', texte: 'Pas encore de pop-up. Créez le premier avec « Nouveau pop-up ».' }));
    donnees.popups.forEach(function (p) {
      var e = etat(p);
      var nbRep = donnees.reponses.filter(function (r) { return r.popup === p.nom; }).length;
      var actions = el('div', { classe: 'esp-item__actions' });
      var modifier = el('button', { type: 'button', classe: 'bouton bouton--contour-clair', texte: 'Modifier' });
      modifier.addEventListener('click', function () { ouvrirEditeur(p); });
      actions.appendChild(modifier);
      if (p.type === 'jeu') {
        var tirer = el('button', { type: 'button', classe: 'bouton bouton--cuivre', texte: 'Tirer au sort' });
        tirer.addEventListener('click', function () { tirage(p, tirer); });
        actions.appendChild(tirer);
      }
      var basculer = el('button', { type: 'button', classe: 'esp-lien', texte: p.affiche ? 'Masquer du site' : 'Afficher sur le site' });
      basculer.addEventListener('click', function () {
        occupe(basculer, true);
        appeler('afficher', { ligne: p.ligne, nom: p.nom, affiche: !p.affiche }).then(function (r) {
          occupe(basculer, false);
          if (traiter(r, 'global')) message('global', p.affiche ? '« ' + p.nom + ' » est masqué.' : '« ' + p.nom + ' » est affiché (aux dates choisies).', 'ok');
        });
      });
      actions.appendChild(basculer);
      var suppr = el('button', { type: 'button', classe: 'esp-lien', texte: 'Supprimer' });
      suppr.addEventListener('click', function () {
        var avert = nbRep ? '\n\nSes ' + nbRep + ' réponse(s) restent dans « Mes réponses ».' : '';
        if (!window.confirm('Supprimer le pop-up « ' + p.nom + ' » ?' + avert)) return;
        appeler('supprimer', { ligne: p.ligne, nom: p.nom }).then(function (r) {
          if (traiter(r, 'global')) message('global', '« ' + p.nom + ' » est supprimé.', 'ok');
        });
      });
      actions.appendChild(suppr);

      liste.appendChild(el('li', { classe: 'esp-item' }, [
        el('div', { classe: 'esp-item__tete' }, [
          el('h2', { classe: 'esp-item__nom', texte: p.nom }),
          el('span', { classe: 'esp-item__type', texte: TYPES[p.type] }),
          el('span', { classe: 'esp-etat esp-etat--' + e.classe, texte: e.texte })
        ]),
        el('p', { classe: 'esp-item__ligne', texte: p.titre }),
        el('p', { classe: 'esp-item__doux', texte: periode(p) + ' · ' + (nbRep ? nbRep + ' réponse' + (nbRep > 1 ? 's' : '') : 'aucune réponse') + (p.en.titre ? ' · version anglaise' : '') }),
        p.type === 'jeu' && p.resultat ? el('p', { classe: 'esp-resultat', texte: 'Dernier tirage : ' + p.resultat }) : null,
        actions
      ]));
    });

    // Réponses
    var nb = donnees.reponses.length;
    $('[data-nb-reponses]').textContent = nb ? String(nb) : '';
    var filtre = $('[data-filtre]'), choisi = filtre.value;
    filtre.textContent = '';
    filtre.appendChild(el('option', { value: '', texte: 'Tous mes pop-ups' }));
    var noms = [];
    donnees.reponses.forEach(function (r) { if (r.popup && noms.indexOf(r.popup) < 0) noms.push(r.popup); });
    noms.forEach(function (n) { filtre.appendChild(el('option', { value: n, texte: n })); });
    filtre.value = noms.indexOf(choisi) >= 0 ? choisi : '';
    dessinerReponses();

    // Réglages
    $('#r-alerte').checked = !!donnees.reglages.alerte;
    $('#r-adresse').value = donnees.reglages.adresse || '';
    $('#r-whatsapp').checked = donnees.reglages.whatsapp !== false;
  }

  function reponsesFiltrees() {
    var f = $('[data-filtre]').value;
    return donnees.reponses.filter(function (r) { return !f || r.popup === f; });
  }
  function telInternational(tel) {
    var c = String(tel).replace(/[\s.\-()]/g, '');
    if (/^0[1-9]\d{8}$/.test(c)) return '33' + c.slice(1);
    return c.replace(/^\+|^00/, '');
  }
  function dessinerReponses() {
    var liste = $('[data-liste-reponses]'), rs = reponsesFiltrees();
    liste.textContent = '';
    $('[data-compte]').textContent = rs.length ? rs.length + ' réponse' + (rs.length > 1 ? 's' : '') + ', les plus récentes d’abord' : '';
    if (!rs.length) liste.appendChild(el('li', { classe: 'esp-item', texte: 'Pas encore de réponse.' }));
    rs.slice(0, 300).forEach(function (r) {
      var tel = el('a', { href: 'tel:' + String(r.tel).replace(/[^\d+]/g, ''), texte: r.tel });
      var wa = el('a', { href: 'https://wa.me/' + telInternational(r.tel), target: '_blank', rel: 'noopener', texte: 'WhatsApp' });
      var accords = [];
      if (r.type === 'Jeu concours') accords.push(r.nouvelles === 'oui' ? 'veut recevoir vos nouvelles' : 'ne veut pas recevoir vos nouvelles');
      else if (r.recontact) accords.push('accepte d’être recontacté');
      var effacer = el('button', { type: 'button', classe: 'esp-lien', texte: 'Effacer ce contact' });
      effacer.addEventListener('click', function () {
        if (!window.confirm('Effacer définitivement la réponse de ' + r.prenom + ' (' + r.tel + ') ?\n\nÀ faire quand une personne vous demande d’effacer ses données.')) return;
        appeler('supprimerReponse', { ligne: r.ligne, tel: r.tel }).then(function (x) {
          if (traiter(x, 'global')) message('global', 'Le contact de ' + r.prenom + ' est effacé.', 'ok');
        });
      });
      liste.appendChild(el('li', { classe: 'esp-item esp-reponse' }, [
        el('div', { classe: 'esp-item__tete' }, [
          el('h2', { classe: 'esp-item__nom', texte: r.prenom + (r.chien ? ' · ' + r.chien : '') }),
          el('span', { classe: 'esp-item__doux', texte: r.recu })
        ]),
        r.reponse ? el('p', { classe: 'esp-reponse__texte', texte: '« ' + r.reponse + ' »' }) : null,
        el('p', { classe: 'esp-item__ligne' }, [tel, ' · ', wa, r.instagram ? ' · Instagram ' + r.instagram : '']),
        el('p', { classe: 'esp-item__doux', texte: r.popup + (r.langue === 'EN' ? ' · site anglais' : '') + (accords.length ? ' · ' + accords.join(', ') : '') }),
        el('div', { classe: 'esp-item__actions' }, [effacer])
      ]));
    });
    if (rs.length > 300) liste.appendChild(el('li', { classe: 'esp-aide', texte: 'Les 300 plus récentes sont affichées. Le fichier Excel les contient toutes.' }));
  }
  $('[data-filtre]').addEventListener('change', dessinerReponses);

  /* ---------- Export Excel (fichier CSV, s'ouvre dans Excel) ---------- */
  $('[data-exporter]').addEventListener('click', function () {
    var rs = reponsesFiltrees();
    var entetes = ['Reçu le', 'Pop-up', 'Type', 'Langue', 'Question', 'Réponse', 'Prénom', 'Chien', 'Téléphone', 'Instagram', 'Accepte d’être recontacté', 'A accepté le règlement', 'Accepte les nouvelles', 'Page du site'];
    var cellule = function (v) {
      var s = String(v === undefined || v === null ? '' : v);
      if (/^[=+\-@]/.test(s)) s = '\'' + s; // jamais de formule à l'ouverture dans Excel
      return '"' + s.replace(/"/g, '""') + '"';
    };
    var lignes = [entetes.map(cellule).join(';')].concat(rs.map(function (r) {
      return [r.recu, r.popup, r.type, r.langue, r.question, r.reponse, r.prenom, r.chien, r.tel, r.instagram, r.recontact, r.reglement, r.nouvelles, r.page].map(cellule).join(';');
    }));
    var blob = new Blob(['﻿' + lignes.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = el('a', { href: URL.createObjectURL(blob), download: 'happy-dog-reponses-' + donnees.aujourdhui + '.csv' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  });

  /* ---------- Tirage au sort ---------- */
  function tirage(p, bouton) {
    if (!window.confirm('Tirer au sort un gagnant pour « ' + p.nom + ' » ?' + (p.bonne ? '\n\nSeules les bonnes réponses (« ' + p.bonne + ' ») participent.' : ''))) return;
    occupe(bouton, true);
    appeler('tirage', { nom: p.nom }).then(function (r) {
      occupe(bouton, false);
      if (!traiter(r, 'global')) return;
      var t = r.tirage;
      $('[data-tirage-titre]').textContent = 'Le gagnant est… ' + t.prenom + ' !';
      $('[data-tirage-detail]').textContent = 'Chien : ' + t.chien + ' · Téléphone : ' + t.tel + (t.instagram ? ' · Instagram : ' + t.instagram : '') + ' · tiré parmi ' + t.total + ' participant' + (t.total > 1 ? 's' : '') + '.';
      $('[data-voile]').hidden = false;
      $('[data-fermer-tirage]').focus();
    });
  }
  $('[data-fermer-tirage]').addEventListener('click', function () { $('[data-voile]').hidden = true; });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') $('[data-voile]').hidden = true; });

  /* ---------- Éditeur ---------- */
  var form = $('#form-popup');
  function champsChoix(langue, valeurs) {
    var zone = $('[data-choix="' + langue + '"]');
    zone.textContent = '';
    for (var i = 0; i < 6; i++) {
      var id = 'choix-' + langue + '-' + i;
      zone.appendChild(el('div', { classe: 'fg', style: 'margin:0' }, [
        el('label', { for: id, classe: 'visuellement-cache', texte: (langue === 'en' ? 'Choix en anglais ' : 'Choix ') + (i + 1) }),
        (function () {
          var inp = el('input', { id: id, type: 'text', maxlength: '60', placeholder: (langue === 'en' ? 'Choice ' : 'Choix ') + (i + 1) + (i < 2 ? '' : ' (facultatif)') });
          if (langue === 'en') inp.setAttribute('lang', 'en');
          inp.value = valeurs[i] || '';
          inp.addEventListener('input', apercu);
          return inp;
        })()
      ]));
    }
  }
  function lireChoix(langue) { return $$('[data-choix="' + langue + '"] input').map(function (i) { return i.value.trim(); }).filter(Boolean); }
  function typeChoisi() { var r = $('input[name="type"]:checked', form); return r ? r.value : 'question'; }

  function adapterType() {
    var t = typeChoisi();
    $$('[data-bloc-jeu]', form).forEach(function (b) { b.hidden = t !== 'jeu'; });
    $$('[data-bloc-choix]', form).forEach(function (b) { b.hidden = t === 'offre'; });
    $('[data-libelle-titre]').textContent = { question: 'La question', jeu: 'La question du jeu', offre: 'Le titre de l’offre' }[t];
    $('[data-libelle-titre-en]').textContent = { question: 'Question in English', jeu: 'Giveaway question in English', offre: 'Offer title in English' }[t];
    $('[data-libelle-texte]').textContent = { question: 'Petit texte (facultatif)', jeu: 'Le lot à gagner', offre: 'Le texte de l’offre' }[t];
    $('#p-bouton').placeholder = 'Par défaut : ' + BOUTONS[t];
    $('#e-bouton').placeholder = 'Default: ' + BOUTONS_EN[t];
    apercu();
  }
  $$('input[name="type"]', form).forEach(function (r) { r.addEventListener('change', adapterType); });

  function apercu() {
    var t = typeChoisi();
    $('[data-ap-bouton]').textContent = $('#p-bouton').value.trim() || BOUTONS[t];
    $('[data-ap-surtitre]').textContent = $('#p-surtitre').value.trim();
    $('[data-ap-titre]').textContent = $('#p-titre').value.trim() || (t === 'offre' ? 'Le titre de votre offre…' : 'Votre question…');
    $('[data-ap-texte]').textContent = $('#p-texte').value.trim();
    var ul = $('[data-ap-choix]');
    ul.textContent = '';
    if (t !== 'offre') {
      lireChoix('fr').forEach(function (c) { ul.appendChild(el('li', { texte: c })); });
      if ($('#p-autre').checked) ul.appendChild(el('li', { texte: 'Autre…' }));
    }
    var fin = $('#p-fin').value, annonce = $('#p-annonce').value;
    $('[data-ap-dates]').textContent = t === 'jeu'
      ? [fin ? 'Jusqu’au ' + dateFr(fin) : '', annonce ? 'Gagnant annoncé le ' + dateFr(annonce) + ' sur Instagram' : ''].filter(Boolean).join(' · ')
      : (t === 'offre' && fin ? 'Jusqu’au ' + dateFr(fin) : '');
  }
  $$('input, textarea', form).forEach(function (c) { c.addEventListener('input', apercu); c.addEventListener('change', apercu); });

  function ouvrirEditeur(p) {
    enEdition = p || null;
    form.reset();
    message('editeur', ''); message('choix', '');
    $$('.is-invalide', form).forEach(function (c) { c.classList.remove('is-invalide'); });
    $$('.fg-erreur', form).forEach(function (z) { z.textContent = ''; });
    $('[data-titre-editeur]').textContent = p ? 'Modifier « ' + p.nom + ' »' : 'Nouveau pop-up';
    var v = p || { type: 'question', nom: '', titre: '', texte: '', choix: [], autre: true, debut: '', fin: '', annonce: '', bouton: '', surtitre: '', bonne: '', affiche: true, en: { titre: '', texte: '', choix: [], bouton: '', surtitre: '' } };
    $('input[name="type"][value="' + v.type + '"]', form).checked = true;
    $('#p-nom').value = v.nom; $('#p-titre').value = v.titre; $('#p-texte').value = v.texte;
    $('#p-autre').checked = !!v.autre; $('#p-bonne').value = v.bonne || '';
    $('#p-debut').value = v.debut || ''; $('#p-fin').value = v.fin || ''; $('#p-annonce').value = v.annonce || '';
    $('#p-bouton').value = v.bouton || ''; $('#p-surtitre').value = v.surtitre || '';
    $('#e-titre').value = v.en.titre || ''; $('#e-texte').value = v.en.texte || '';
    $('#e-bouton').value = v.en.bouton || ''; $('#e-surtitre').value = v.en.surtitre || '';
    $('#p-affiche').checked = v.affiche !== false;
    $('[data-details-en]').open = !!v.en.titre;
    champsChoix('fr', v.choix); champsChoix('en', v.en.choix);
    adapterType();
    ecran('editeur');
    $('#p-nom').focus({ preventScroll: true });
  }
  $('[data-nouveau]').addEventListener('click', function () { ouvrirEditeur(null); });
  $$('[data-annuler]').forEach(function (b) { b.addEventListener('click', function () { ecran('espace'); onglet('popups'); }); });

  form.addEventListener('submit', function (e) {
    e.preventDefault(); // le module de validation est passé avant (champs obligatoires)
    var t = typeChoisi();
    var choix = lireChoix('fr');
    if (t !== 'offre' && !choix.length && !$('#p-autre').checked) { message('choix', MESSAGES.choix, 'erreur'); return; }
    message('choix', '');
    var popup = {
      ligne: enEdition ? enEdition.ligne : 0, type: t, nom: $('#p-nom').value.trim(), titre: $('#p-titre').value.trim(),
      texte: $('#p-texte').value.trim(), choix: choix, autre: $('#p-autre').checked, bonne: $('#p-bonne').value.trim(),
      debut: $('#p-debut').value, fin: $('#p-fin').value, annonce: $('#p-annonce').value,
      bouton: $('#p-bouton').value.trim(), surtitre: $('#p-surtitre').value.trim(), affiche: $('#p-affiche').checked,
      en: { titre: $('#e-titre').value.trim(), texte: $('#e-texte').value.trim(), choix: lireChoix('en'), bouton: $('#e-bouton').value.trim(), surtitre: $('#e-surtitre').value.trim() }
    };
    occupe(form, true); message('editeur', 'Enregistrement…');
    appeler('enregistrer', { popup: popup }).then(function (r) {
      occupe(form, false);
      if (!traiter(r, 'editeur')) return;
      message('editeur', '');
      ecran('espace'); onglet('popups');
      message('global', '« ' + popup.nom + ' » est enregistré.' + (popup.affiche ? ' Il apparaît sur votre site aux dates choisies (1 minute au plus).' : ' Il reste masqué tant que vous ne l’affichez pas.'), 'ok');
    });
  });

  /* ---------- Réglages ---------- */
  $('#form-reglages').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.currentTarget;
    var g = { alerte: $('#r-alerte').checked, adresse: $('#r-adresse').value.trim(), whatsapp: $('#r-whatsapp').checked };
    if (g.alerte && !g.adresse) { message('reglages', 'Indiquez l’adresse qui reçoit les e-mails.', 'erreur'); return; }
    occupe(f, true);
    appeler('reglages', { reglages: g }).then(function (r) {
      occupe(f, false);
      if (traiter(r, 'reglages')) message('reglages', 'Réglages enregistrés.', 'ok');
    });
  });
  $('#form-motdepasse').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.currentTarget;
    if ($('#m-nouveau').value !== $('#m-confirmation').value) { message('motdepasse', 'Les deux nouveaux mots de passe sont différents.', 'erreur'); return; }
    occupe(f, true);
    appeler('motdepasse', { actuel: $('#m-actuel').value, nouveau: $('#m-nouveau').value }).then(function (r) {
      occupe(f, false);
      if (!traiter(r, 'motdepasse')) return;
      f.reset();
      message('motdepasse', 'Mot de passe changé. Notez-le dans un endroit sûr.', 'ok');
    });
  });

  /* ---------- Démonstration (aucune adresse de script) : tout en mémoire, rien n'est enregistré ---------- */
  var D = null;
  function demo(d) {
    if (!D) {
      var auj = new Date(), iso = function (j) { var x = new Date(auj.getTime() + j * 864e5); return x.getFullYear() + '-' + ('0' + (x.getMonth() + 1)).slice(-2) + '-' + ('0' + x.getDate()).slice(-2); };
      D = {
        mdp: 'happydog', jetons: {}, n: 10,
        popups: [
          { ligne: 2, nom: 'Question de décembre', affiche: true, type: 'question', debut: '', fin: '', bouton: 'Et vous ?', surtitre: 'La question du mois', titre: 'Votre plus grand défi avec votre chien, en ce moment ?', texte: '', choix: ['Les aboiements', 'Le rappel', 'La marche en laisse', 'L’anxiété en absence'], autre: true, annonce: '', bonne: '', resultat: '', en: { bouton: 'And you?', surtitre: 'Question of the month', titre: 'Your biggest challenge with your dog right now?', texte: '', choix: ['Barking', 'Recall', 'Walking on the lead', 'Anxiety when left alone'] } },
          { ligne: 3, nom: 'Jeu de Noël (exemple)', affiche: false, type: 'jeu', debut: iso(2), fin: iso(20), bouton: '', surtitre: 'Jeu de Noël', titre: 'Quel est le prénom du chien sur la couverture de mon livre ?', texte: 'À gagner : un exemplaire dédicacé de « Nos chiens, ces héros ».', choix: ['Samba', 'Bahia', 'Paco'], autre: false, annonce: iso(22), bonne: 'Samba', resultat: '', en: { bouton: '', surtitre: '', titre: '', texte: '', choix: [] } },
          { ligne: 4, nom: 'Jeu d’automne (exemple)', affiche: true, type: 'jeu', debut: iso(-40), fin: iso(-10), bouton: '', surtitre: 'Jeu d’automne', titre: 'Combien de chiens dans mon livre ?', texte: 'À gagner : une balade offerte.', choix: ['12', '20', '30'], autre: false, annonce: iso(-8), bonne: '20', resultat: '', en: { bouton: '', surtitre: '', titre: '', texte: '', choix: [] } }
        ],
        reponses: [
          { ligne: 7, recu: '20/10/2026 10:02', popup: 'Jeu d’automne (exemple)', type: 'Jeu concours', langue: 'FR', question: 'Combien de chiens dans mon livre ?', reponse: '20', prenom: 'Exemple Max', chien: 'Tao', tel: '06 00 00 00 03', instagram: '@exemple_max', recontact: 's’il gagne seulement', reglement: 'oui', nouvelles: 'non', page: '/' },
          { ligne: 6, recu: '18/10/2026 19:40', popup: 'Jeu d’automne (exemple)', type: 'Jeu concours', langue: 'FR', question: 'Combien de chiens dans mon livre ?', reponse: '12', prenom: 'Exemple Zoé', chien: 'Rio', tel: '06 00 00 00 04', instagram: '', recontact: 'oui', reglement: 'oui', nouvelles: 'oui', page: '/' },
          { ligne: 5, recu: '15/10/2026 08:12', popup: 'Jeu d’automne (exemple)', type: 'Jeu concours', langue: 'FR', question: 'Combien de chiens dans mon livre ?', reponse: '20', prenom: 'Exemple Jade', chien: 'Nala', tel: '06 00 00 00 05', instagram: '', recontact: 'oui', reglement: 'oui', nouvelles: 'oui', page: '/' },
          { ligne: 4, recu: '30/11/2026 18:42', popup: 'Question de décembre', type: 'Question', langue: 'FR', question: 'Votre plus grand défi avec votre chien, en ce moment ?', reponse: 'Le rappel', prenom: 'Exemple Léa', chien: 'Pixel, 2 ans', tel: '06 00 00 00 01', instagram: '', recontact: 'oui', reglement: '', nouvelles: '', page: '/' },
          { ligne: 3, recu: '29/11/2026 09:15', popup: 'Question de décembre', type: 'Question', langue: 'EN', question: 'Your biggest challenge with your dog right now?', reponse: 'Barking', prenom: 'Exemple Tom', chien: 'Oslo', tel: '+44 7700 900000', instagram: '', recontact: 'oui', reglement: '', nouvelles: '', page: '/happy-dog-apercu/en/' },
          { ligne: 2, recu: '28/11/2026 21:03', popup: 'Question de décembre', type: 'Question', langue: 'FR', question: 'Votre plus grand défi avec votre chien, en ce moment ?', reponse: 'L’anxiété en absence', prenom: 'Exemple Inès', chien: 'Lou, chiot', tel: '06 00 00 00 02', instagram: '', recontact: 'oui', reglement: '', nouvelles: '', page: '/education-chiot-saint-tropez/' }
        ],
        tirages: [], reglages: { alerte: true, adresse: 'happydog.sttropez@gmail.com', whatsapp: true }, aujourdhui: iso(0)
      };
    }
    var copie = function () {
      var j = null;
      D.popups.forEach(function (p) { if (!j && p.affiche && (!p.debut || p.debut <= D.aujourdhui) && (!p.fin || p.fin >= D.aujourdhui)) j = p; });
      return JSON.parse(JSON.stringify({ popups: D.popups, reponses: D.reponses, tirages: D.tirages, reglages: D.reglages, aujourdhui: D.aujourdhui, duJour: j ? j.nom : '' }));
    };
    var trouver = function (ligne, nom) { return D.popups.filter(function (p) { return p.ligne === ligne && p.nom === nom; })[0]; };
    if (d.action === 'connexion') {
      if (d.motdepasse !== D.mdp) return { ok: false, erreur: 'motdepasse', restants: 5 };
      var j = 'demo-' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
      D.jetons[j] = true; return { ok: true, jeton: j };
    }
    if (d.action === 'oubli') { D.code = String(Math.floor(100000 + Math.random() * 900000)); return { ok: true, adresse: 'ha•••@gmail.com', demo: D.code }; }
    if (d.action === 'reinitialiser') {
      if (!D.code) return { ok: false, erreur: 'code-expire' };
      if (String(d.code).replace(/\s/g, '') !== D.code) return { ok: false, erreur: 'code', restants: 4 };
      if (String(d.nouveau).length < 10) return { ok: false, erreur: 'court' };
      D.mdp = d.nouveau; D.code = ''; return { ok: true };
    }
    if (!D.jetons[d.jeton]) return { ok: false, erreur: 'session' };
    switch (d.action) {
      case 'lire': return { ok: true, donnees: copie() };
      case 'enregistrer':
        var p = d.popup;
        if (!p.nom || !p.titre) return { ok: false, erreur: 'champs' };
        if (p.debut && p.fin && p.fin < p.debut) return { ok: false, erreur: 'dates' };
        if (D.popups.some(function (x) { return x.ligne !== p.ligne && x.nom.toLowerCase() === p.nom.toLowerCase(); })) return { ok: false, erreur: 'nom' };
        var ancien = D.popups.filter(function (x) { return x.ligne === p.ligne; })[0];
        if (ancien && ancien.nom !== p.nom && D.reponses.some(function (r) { return r.popup === ancien.nom; })) return { ok: false, erreur: 'renommer' };
        var v = JSON.parse(JSON.stringify(p)); v.resultat = ancien ? ancien.resultat : '';
        if (v.type === 'offre') { v.choix = []; v.autre = false; v.en.choix = []; }
        if (ancien) D.popups[D.popups.indexOf(ancien)] = v; else { v.ligne = ++D.n; D.popups.push(v); }
        return { ok: true, donnees: copie() };
      case 'afficher':
        var a = trouver(d.ligne, d.nom); if (!a) return { ok: false, erreur: 'introuvable' };
        a.affiche = d.affiche === true; return { ok: true, donnees: copie() };
      case 'supprimer':
        var s = trouver(d.ligne, d.nom); if (!s) return { ok: false, erreur: 'introuvable' };
        D.popups.splice(D.popups.indexOf(s), 1); return { ok: true, donnees: copie() };
      case 'tirage':
        var jeu = D.popups.filter(function (x) { return x.nom === d.nom; })[0];
        var vus = {}, parts = D.reponses.filter(function (r) {
          if (r.popup !== d.nom || r.type !== 'Jeu concours') return false;
          if (jeu && jeu.bonne && r.reponse.toLowerCase() !== jeu.bonne.toLowerCase()) return false;
          if (vus[r.tel]) return false; vus[r.tel] = true; return true;
        });
        if (parts.length) { var gg = parts[Math.floor(Math.random() * parts.length)]; if (jeu) jeu.resultat = 'Gagnant : ' + gg.prenom + ' · Chien : ' + gg.chien + ' · Tiré parmi ' + parts.length + ' participant(s)'; D.tirages.unshift({ le: '', jeu: d.nom, participants: parts.length, gagnant: gg.prenom, tel: gg.tel, instagram: gg.instagram }); return { ok: true, tirage: { prenom: gg.prenom, chien: gg.chien, tel: gg.tel, instagram: gg.instagram, total: parts.length }, donnees: copie() }; }
        if (!parts.length) return { ok: false, erreur: 'tirage', message: 'Aucun participant pour « ' + d.nom + ' » (en démonstration, il n’y a pas de vraies participations).' };
        var g = parts[Math.floor(Math.random() * parts.length)];
        return { ok: true, tirage: { prenom: g.prenom, chien: g.chien, tel: g.tel, instagram: g.instagram, total: parts.length }, donnees: copie() };
      case 'supprimerReponse':
        var rr = D.reponses.filter(function (r) { return r.ligne === d.ligne && r.tel === d.tel; })[0];
        if (!rr) return { ok: false, erreur: 'introuvable' };
        D.reponses.splice(D.reponses.indexOf(rr), 1); return { ok: true, donnees: copie() };
      case 'reglages':
        if (d.reglages.adresse && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(d.reglages.adresse)) return { ok: false, erreur: 'adresse' };
        D.reglages = { alerte: d.reglages.alerte === true, adresse: d.reglages.adresse, whatsapp: d.reglages.whatsapp !== false };
        return { ok: true, donnees: copie() };
      case 'motdepasse':
        if (d.actuel !== D.mdp) return { ok: false, erreur: 'motdepasse' };
        if (String(d.nouveau).length < 10) return { ok: false, erreur: 'court' };
        D.mdp = d.nouveau; return { ok: true };
      case 'deconnexion': delete D.jetons[d.jeton]; return { ok: true };
    }
    return { ok: false, erreur: 'action' };
  }

  /* ---------- Démarrage ---------- */
  if (!ESPACE_SCRIPT) $('[data-demo]').hidden = false;
  if (jeton) {
    if (!ESPACE_SCRIPT) { jeton = ''; sessionStorage.removeItem(CLE); ecran('connexion'); } // démo : rien n'est gardé
    else recharger('reprise');
  } else ecran('connexion');
})();
