# Routeur 4G/5G ZTE

Suivez votre **routeur 4G/5G ZTE** depuis Gladys Assistant : la force et la qualité du signal mobile,
l'opérateur et le type de réseau, l'état des données mobiles, les données consommées ce mois-ci et les
SMS non lus, avec des scènes sur SMS reçu. Tout reste sur votre réseau local : l'intégration parle au
routeur par goform, l'interface de ses pages web, sans aucun cloud.

Développée sans le matériel : vos retours sont bienvenus, dans
[les issues du projet](https://github.com/guim31/gladys-zte-router/issues). Cette intégration n'est
pas affiliée à ZTE.

## Aperçu

- **Signal** : barres de signal (0 à 5), RSRP, RSRQ et SINR de la cellule 4G, et de la cellule 5G
  quand le routeur est connecté en 5G.
- **Réseau** : type de réseau (5G, 5G NSA, 4G+, 4G, 3G, 2G ou Pas de service) et opérateur.
- **Données mobiles** : l'état de la connexion de données, et les données du mois telles que le
  routeur les compte.
- **SMS** : le nombre de SMS non lus, et un déclencheur de scène pour chaque SMS reçu.
- **Envoi de SMS, désactivé par défaut** : une action de scène, une fois autorisée.
- **Widget** : le routeur en un coup d'œil.

## Prérequis

- Un routeur ou MiFi ZTE dont l'interface web utilise goform (`/goform/goform_get_cmd_process`),
  joignable depuis Gladys sur le réseau local.
- Le mot de passe de son interface web (souvent imprimé sur l'étiquette sous le routeur).
- Gladys Assistant 5.1 ou plus récent.

### Modèles pris en charge

Les routeurs et MiFi 4G/5G de ZTE et des opérateurs qui les vendent sous leur nom : MC801A (HyperBox
5G), MC888, MC889, MF286, MF286R, MF289F (GigaCube, Gigabox), MF279, MF823, MF831, MF920, MF971… Les
trois méthodes de connexion de ces firmwares sont prises en charge : SHA-256 avec un nonce à usage
unique (la plupart des firmwares récents), SHA-256 simple, et Base64 (les pages les plus anciennes).
La méthode est lue sur le routeur avant l'envoi du mot de passe. Non pris en charge : les firmwares
ZXIC (`/reqproc/proc_get`), le ZTE G5 Ultra, les firmwares qui demandent un nom d'utilisateur, et les
box fibre (GPON) ZTE.

## Configuration

- **Adresse du routeur** : l'adresse locale de l'interface web, par exemple `192.168.0.1` (ou
  `192.168.32.1`, `192.168.8.1` selon l'opérateur). Ajoutez `:port` au besoin, et commencez par
  `https://` si le routeur ne répond qu'en HTTPS (son certificat auto-signé est accepté).
- **Mot de passe** : le mot de passe de l'interface web.
- **Intervalle de rafraîchissement** : de 15 secondes à 5 minutes (30 secondes par défaut).
- **Autoriser l'envoi de SMS** : désactivé par défaut. Activé, l'action de scène « Envoyer un SMS »
  peut envoyer des messages depuis la SIM du routeur ; votre forfait peut les facturer.
- **Langue des noms** : la langue des noms de fonctionnalités et du type de réseau, fixés quand
  l'appareil est ajouté à Gladys (français par défaut).

Lancez ensuite **Tester la connexion**, puis ajoutez le routeur depuis l'onglet **Découverte**.

## Appareils

### Le routeur

Un appareil par routeur, nommé d'après son modèle (par exemple « ZTE MC801A »). Une fonctionnalité
apparaît dès que le routeur a donné sa valeur au moins une fois : un routeur 4G n'a pas de
fonctionnalité 5G.

| Fonctionnalité             | Type                | Remarques                                     |
| -------------------------- | ------------------- | --------------------------------------------- |
| Barres de signal           | signal, 0 à 5       | comme affichées par le routeur                |
| RSRP 4G (dBm)              | signal, entier      | puissance reçue, -80 est bon, -110 est faible |
| RSRQ 4G (dB)               | signal, entier      | qualité, -10 est bon, -15 est médiocre        |
| SINR 4G (dB)               | signal, entier      | signal sur bruit, 20 est excellent            |
| RSRP 5G (dBm)              | signal, entier      | la cellule 5G, en 5G seulement                |
| RSRQ 5G (dB)               | signal, entier      | la cellule 5G                                 |
| SINR 5G (dB)               | signal, entier      | la cellule 5G                                 |
| Type de réseau             | texte               | 5G, 5G NSA, 4G+, 4G, 3G, 2G, Pas de service   |
| Opérateur                  | texte               | le réseau utilisé par le routeur              |
| Données mobiles connectées | binaire, 1 connecté | la connexion de données du routeur            |
| Données du mois            | taille, Go          | reçues + envoyées, comptées par le routeur    |
| SMS non lus                | compteur            | messages du routeur pas encore lus            |

Les valeurs sont lues à l'intervalle choisi et seuls les changements sont envoyés à Gladys. L'arrondi
est à l'unité : le routeur lui-même donne la plupart de ces valeurs en entiers.

## Widgets

**Routeur ZTE** : les barres de signal, les données du mois, les SMS non lus, puis une liste d'états
avec les données mobiles, le réseau et l'opérateur, le RSRP et le SINR. Chaque bloc peut être masqué
dans les réglages du widget. Le widget fonctionne avant même l'ajout de l'appareil à Gladys.

## Déclencheurs de scène

- **SMS reçu** : le routeur a reçu un SMS. Variables : expéditeur, texte, date. Laissez le filtre
  d'expéditeur vide pour tout numéro, ou saisissez-le comme le routeur l'affiche (souvent avec
  l'indicatif du pays, `+33…`). Le texte du SMS n'est jamais écrit dans les logs de l'intégration.
  Les anciens messages, présents avant le démarrage de l'intégration, ne déclenchent rien.
- **Données mobiles perdues** : la connexion de données du routeur tombe. Variable : dernier type de réseau. Un routeur éteint ou injoignable ne déclenche rien : le statut de l'intégration et l'appareil le montrent injoignable.
- **Données mobiles rétablies** : elle revient. Variables : type de réseau, durée de la coupure
  (minutes).

Pour un seuil de signal (RSRP sous -110 dBm, par exemple), utilisez le déclencheur d'appareil habituel
de Gladys sur la fonctionnalité correspondante : il propose déjà des seuils.

## Actions de scène

**Envoyer un SMS** : envoie un SMS depuis la SIM du routeur, vers un numéro de téléphone (chiffres,
avec `+` et l'indicatif du pays) avec un message de 335 caractères au plus (envoyé en GSM 7 bits quand tous les caractères le permettent, ce qui coûte moins de parties) ; les variables de scène
sont utilisables dans les deux. Nécessite **Autoriser l'envoi de SMS** dans la configuration, sinon
l'action échoue en rouge. Sortie : `status`, `sent` quand le routeur a confirmé l'envoi, `pending`
quand il a pris le message sans confirmer encore.

## Actions de configuration

**Tester la connexion** : se connecte au routeur tout de suite (même après un mot de passe refusé), le
lit, et affiche son modèle, son firmware, le réseau, le signal, les données mobiles, les SMS non lus et
si l'envoi de SMS est autorisé.

## Exemples de scènes

- Recevoir sur Telegram les SMS de votre alarme ou de votre ouvre-portail GSM : déclencheur **SMS
  reçu** avec l'expéditeur de l'alarme, action « Envoyer un message » avec
  `{{triggerEvent.data.text}}`.
- Être prévenu quand le lien 4G tombe : déclencheur **Données mobiles perdues**, puis une notification.
- Un rapport quotidien par SMS depuis une maison sans box Internet : une scène planifiée avec
  **Envoyer un SMS**.

## Utilisation du réseau

Tout reste local, entre Gladys et le routeur. À chaque lecture, l'intégration se connecte (le routeur
donne un nonce à usage unique), lit toutes les valeurs en une requête, lit la liste des 20 derniers SMS
quand le nombre de non lus change et toutes les 5 minutes, puis se déconnecte : le routeur n'accepte qu'une session
d'administration, et la déconnexion laisse l'interface web utilisable. Cela fait cinq requêtes par
lecture. Rien n'est écrit dans le routeur, à part les SMS que vous envoyez.

## Dépannage

- **Le routeur ne répond pas à cette adresse** : vérifiez l'adresse, et que Gladys joint le routeur
  (le routeur est souvent une passerelle sur un autre sous-réseau que votre réseau principal).
- **Pas d'interface web goform ZTE à cette adresse** : un autre appareil répond, ou un firmware que
  l'intégration ne prend pas encore en charge (voir Modèles pris en charge).
- **Mot de passe refusé par le routeur** : vérifiez le mot de passe ; l'intégration attend ensuite une
  heure avant de réessayer (quelques échecs bloquent la connexion), ou réessaie tout de suite quand
  vous enregistrez la configuration ou lancez Tester la connexion.
- **Trop de connexions échouées** : le routeur refuse toute connexion quelques minutes ; l'intégration
  attend dix minutes.
- **Quelqu'un est connecté à l'interface web** : ces routeurs n'acceptent qu'un administrateur à la
  fois. La lecture reprend deux minutes après votre déconnexion de l'interface web. Le même message apparaît quand le routeur dit qu'une session est déjà ouverte depuis l'adresse de Gladys : l'intégration s'efface alors plutôt que de fermer cette session.
- Plus de détails avec `LOG_LEVEL=debug` dans les logs de l'intégration (jamais le mot de passe, ni
  les numéros ni les textes des SMS).

## Limites

- Développée sans le matériel, à partir des réponses goform publiées de ces routeurs et de leurs outils
  open source : certains firmwares peuvent nommer une valeur autrement.
- Un SMS lu dans l'interface web avant la lecture suivante de l'intégration ne déclenche rien.
- Les firmwares récents qui chiffrent le contenu des SMS donnent un texte vide au déclencheur, et l'envoi de SMS y est refusé.
- Les données du mois sont le compteur du routeur, remis à zéro le jour qu'il choisit.
- L'intégration ne marque pas les SMS comme lus, et ne les supprime pas.

## Retours

Questions, modèles qui fonctionnent ou non, valeurs manquantes : ouvrez une issue sur
[github.com/guim31/gladys-zte-router/issues](https://github.com/guim31/gladys-zte-router/issues).
La connaissance du protocole vient des projets open source qui pilotent ces routeurs
(python-zte-mc801a, ZTE-MC-Home-assistant, cpe-dash).
