---
title: Privacy
description: What Onnich sends over the network, to whom, and when.
---

# Privacy

- Your designs, file names, layer names, text, prompts, and keys stay on your device unless you save them to a server, share them, or sync them yourself.
- Onnich sends no usage stats, no daily ping, no error reports, and no feedback.
- The app talks to the team server you sign in to, to the people you edit a file with, and, in the desktop app, to GitHub to check for updates. Anything else happens only when you use the feature that needs it, listed below.

## No telemetry

Onnich's builds send nothing about how you use the app. The code that could send a ping, usage events, or reports is switched off when the app is built, whatever the build is configured with ([`src/app/telemetry/config.ts`](https://github.com/MHASK/forevector/blob/main/src/app/telemetry/config.ts)).

**Help → Report a Problem…** opens a new issue on GitHub in your browser, with the app's version and platform filled in. Nothing is sent until you submit it there yourself.

## Your team server

When you sign in to a team server, the app talks to that server: to sign you in, to list your projects and files, to save and open files there, and to connect the people editing a file together. Files you save there are uploaded to the storage that server names. What the server keeps is up to whoever runs it.

## Editing together

In a live room, changes go directly between the people in it. The room finds its peers through your team server, or through a signalling server you enter in **Settings → General**; when a direct connection is not possible, a TURN relay from the same place carries the traffic. Public signalling brokers and relays are used only if you turn them on there. With none of these set up, the room does not connect at all.

## Updates

The desktop app checks for a newer release shortly after it opens, and when you choose **Help → Check for Updates…**. It reads the latest release's `latest.json` from Onnich's repository on GitHub, and downloads the update from there if you install it. Turn the launch check off in **Settings → General**.

## Features that reach the network

These connect only when you use them, and only to the service named.

| Feature                 | Where it connects                                                                                                                                                                                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fonts                   | Google Fonts and Fontsource, and Bunny Fonts and Fontshare once turned on, for a font a document uses that is not installed, and in the web app for the list of families they offer; turn them off in **Settings → Fonts**                                    |
| AI chat and image tools | The provider you configure, with your own key, or the AI service your team server names; the list of models and their limits comes from models.dev                                                                                                           |
| Icons                   | The Iconify API, when you or an AI agent search for or insert icons, and jsDelivr and Google Fonts for Material Symbols                                                                                                                                       |
| Icons in imported HTML  | jsDelivr, for an index of icons, and the Iconify API, for the candidate icons an inline SVG is compared with, by name (the SVG is never sent), when you import or paste HTML; turn it off in **Settings → Editor**, or pass `--no-icon-names` to `onnich import` |
| Open from URL           | The address you open, and the stylesheets, fonts, and pictures its page links, fetched from your device                                                                                                                                                       |
| Stock photos            | Unsplash or Pexels, with your own key, when you search them or place one of their photos                                                                                                                                                                      |
| Cloud storage           | The storage provider you configure                                                                                                                                                                                                                            |

Onnich is open source, so each of these can be checked in [its repository](https://github.com/MHASK/forevector).
