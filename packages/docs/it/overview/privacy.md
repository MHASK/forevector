---
title: Privacy
description: "Cosa invia Onnich in rete, a chi e quando."
---

# Privacy

- I tuoi design, i nomi dei file e dei livelli, i testi, i prompt e le chiavi restano sul tuo dispositivo, a meno che tu stesso non li salvi su un server, li condivida o li sincronizzi.
- Onnich non invia statistiche di utilizzo, né un ping giornaliero, né segnalazioni di errori, né feedback.
- L’app comunica con il server del team a cui accedi, con le persone con cui modifichi un file e, nell’app desktop, con GitHub per cercare aggiornamenti. Tutto il resto avviene solo quando usi la funzionalità che ne ha bisogno; sono elencate qui sotto.

## Nessuna telemetria

Le build di Onnich non inviano nulla su come usi l’app. Il codice che potrebbe inviare un ping, eventi di utilizzo o segnalazioni viene disattivato quando l’app viene compilata, qualunque sia la configurazione della build ([`src/app/telemetry/config.ts`](https://github.com/MHASK/forevector/blob/main/src/app/telemetry/config.ts)).

**Aiuto → Segnala un problema…** apre nel browser una nuova issue su GitHub, con la versione e la piattaforma dell’app già compilate. Non viene inviato nulla finché non la invii tu da lì.

## Il server del tuo team

Quando accedi a un server del team, l’app comunica con quel server: per farti accedere, elencare i tuoi progetti e file, salvare e aprire file lì e collegare le persone che modificano un file insieme. I file che salvi lì vengono caricati nello spazio di archiviazione indicato da quel server. Cosa conserva il server dipende da chi lo gestisce.

## Modificare insieme

In una stanza dal vivo, le modifiche passano direttamente tra le persone presenti. La stanza trova i partecipanti tramite il server del tuo team, o tramite un server di segnalazione che inserisci in **Impostazioni → Generali**; quando non è possibile una connessione diretta, un relay TURN dallo stesso posto trasporta il traffico. I broker di segnalazione e i relay pubblici vengono usati solo se li attivi lì. Se nulla di questo è configurato, la stanza non si connette affatto.

## Aggiornamenti

L’app desktop cerca una versione più recente poco dopo l’avvio, e quando scegli **Aiuto → Controlla aggiornamenti…**. Legge il `latest.json` dell’ultima versione dal repository di Onnich su GitHub, e da lì scarica l’aggiornamento se lo installi. Disattiva il controllo all’avvio in **Impostazioni → Generali**.

## Funzionalità che usano la rete

Si collegano solo quando le usi, e solo al servizio indicato.

| Funzionalità | Dove si collega |
| --- | --- |
| Font | Google Fonts e Fontsource, e Bunny Fonts e Fontshare una volta attivati, per un font usato da un documento e non installato, e nell’app web per l’elenco delle famiglie offerte; disattivali in **Impostazioni → Font** |
| Chat IA e strumenti per immagini | Il provider che configuri, con la tua chiave, o il servizio di IA indicato dal server del tuo team; l’elenco dei modelli e i loro limiti provengono da models.dev |
| Icone | L’API di Iconify, quando tu o un agente IA cercate o inserite icone, e jsDelivr e Google Fonts per Material Symbols |
| Icone nell’HTML importato | jsDelivr, per un indice di icone, e l’API di Iconify, per le icone candidate con cui viene confrontato un SVG inline, per nome (l’SVG non viene mai inviato), quando importi o incolli HTML; disattivalo in **Impostazioni → Editor**, o passa `--no-icon-names` a `onnich import` |
| Apri da URL | L’indirizzo che apri, e i fogli di stile, i font e le immagini collegati dalla sua pagina, scaricati dal tuo dispositivo |
| Foto stock | Unsplash o Pexels, con la tua chiave, quando li cerchi o inserisci una delle loro foto |
| Archiviazione cloud | Il provider di archiviazione che configuri |

Onnich è open source, quindi ognuno di questi punti si può verificare nel [suo repository](https://github.com/MHASK/forevector).
