---
title: Privacidad
description: Qué envía Onnich por la red, a quién y cuándo.
---

# Privacidad

- Tus diseños, nombres de archivo, nombres de capa, textos, prompts y claves se quedan en tu dispositivo, salvo que tú mismo los guardes en un servidor, los compartas o los sincronices.
- Onnich no envía estadísticas de uso, ni un ping diario, ni informes de errores, ni comentarios.
- La app habla con el servidor de equipo en el que inicias sesión, con las personas con las que editas un archivo y, en la app de escritorio, con GitHub para buscar actualizaciones. Todo lo demás ocurre solo cuando usas la función que lo necesita; se enumeran más abajo.

## Sin telemetría

Las compilaciones de Onnich no envían nada sobre cómo usas la app. El código que podría enviar un ping, eventos de uso o informes queda desactivado al compilar la app, sea cual sea su configuración ([`src/app/telemetry/config.ts`](https://github.com/MHASK/forevector/blob/main/src/app/telemetry/config.ts)).

**Ayuda → Informar de un problema…** abre en tu navegador una nueva incidencia en GitHub, con la versión y la plataforma de la app ya rellenadas. No se envía nada hasta que tú la envías allí.

## Tu servidor de equipo

Cuando inicias sesión en un servidor de equipo, la app habla con ese servidor: para iniciar tu sesión, listar tus proyectos y archivos, guardar y abrir archivos allí y conectar entre sí a las personas que editan un archivo. Los archivos que guardas allí se suben al almacenamiento que indica ese servidor. Lo que el servidor conserva depende de quien lo administra.

## Editar en equipo

En una sala en directo, los cambios van directamente entre las personas que están en ella. La sala encuentra a sus participantes a través de tu servidor de equipo o de un servidor de señalización que introduces en **Ajustes → General**; cuando no es posible una conexión directa, un relé TURN del mismo lugar transporta el tráfico. Los brokers de señalización y relés públicos solo se usan si los activas allí. Si no hay nada de esto configurado, la sala no se conecta.

## Actualizaciones

La app de escritorio busca una versión más reciente poco después de abrirse y cuando eliges **Ayuda → Buscar actualizaciones…**. Lee el `latest.json` de la última versión del repositorio de Onnich en GitHub y descarga de allí la actualización si la instalas. Desactiva la búsqueda al abrir en **Ajustes → General**.

## Funciones que usan la red

Solo se conectan cuando las usas, y solo al servicio indicado.

| Función | A dónde se conecta |
| --- | --- |
| Fuentes | Google Fonts y Fontsource, y Bunny Fonts y Fontshare cuando se activan, para una fuente que usa un documento y no está instalada, y en la app web para la lista de familias que ofrecen; desactívalas en **Ajustes → Fuentes** |
| Chat de IA y herramientas de imagen | El proveedor que configuras, con tu propia clave, o el servicio de IA que indica tu servidor de equipo; la lista de modelos y sus límites viene de models.dev |
| Iconos | La API de Iconify, cuando tú o un agente de IA buscáis o insertáis iconos, y jsDelivr y Google Fonts para Material Symbols |
| Iconos en HTML importado | jsDelivr, para un índice de iconos, y la API de Iconify, para los iconos candidatos con los que se compara un SVG en línea, por nombre (el SVG nunca se envía), cuando importas o pegas HTML; desactívalo en **Ajustes → Editor** o pasa `--no-icon-names` a `onnich import` |
| Abrir desde URL | La dirección que abres, y las hojas de estilo, fuentes e imágenes que enlaza su página, descargadas desde tu dispositivo |
| Fotos de stock | Unsplash o Pexels, con tu propia clave, cuando buscas en ellos o colocas una de sus fotos |
| Almacenamiento en la nube | El proveedor de almacenamiento que configuras |

Onnich es de código abierto, así que cada uno de estos puntos se puede comprobar en [su repositorio](https://github.com/MHASK/forevector).
