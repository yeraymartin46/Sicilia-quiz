# Sicília Quiz

App de quiz en clase para el INS Sicília: partidas con código o enlace para Google Classroom, ambientaciones con mascota, notas de 1 a 4 y quizzes que se importan desde texto.

## Cómo funciona

- **Profesorado** (correos de `js/config.js`): crea y edita quizzes, lanza partidas, ve las notas de todos y configura la pantalla de entrada.
- **Alumnado**: entra solo con su cuenta `@iesicilia.cat`, escribe el código (o abre el enlace), elige un nombre de jugador sin emojis y juega desde su móvil. En "Mis notas" solo ve las suyas.
- **Nota**: de 1 a 4 según el porcentaje de aciertos (por defecto: menos del 50 % = 1, 50 % = 2, 70 % = 3, 90 % = 4). La rapidez solo cuenta para el ranking.

## Tipos de pregunta

En el editor, cada pregunta tiene un desplegable para elegir su tipo:

| Tipo | Cómo juega el alumno | Cuenta para la nota |
|---|---|---|
| 🔷 4 opciones | Toca una respuesta | Sí |
| ✅ Verdadero o falso | Toca Verdadero o Falso | Sí |
| ☑️ Varias correctas | Toca todas las correctas y pulsa Enviar (acierto solo si marca todas y ninguna incorrecta) | Sí |
| 🔗 Relacionar | Toca un concepto y después su pareja. El concepto puede ser una imagen | Sí |
| 🔢 Ordenar | Toca los elementos en orden | Sí |
| ⌨️ Escribir la respuesta | Escribe la respuesta (no importan mayúsculas, acentos ni signos) | Sí |
| 📊 Encuesta | Vota una opción | No |

La nota de 1 a 4 se calcula sobre las preguntas que cuentan (las encuestas no).

## Formato para importar

Los quizzes antiguos siguen valiendo tal cual. Cada pregunta en una línea y debajo sus respuestas (`*` correcta, `-` incorrecta):

```
1. Pregunta de 4 opciones
* correcta
- incorrecta
- incorrecta

2. El Sol es una estrella.
* Verdadero
- Falso

3. ¿Cuáles son planetas rocosos?
* Mercurio
* Marte
- Júpiter

4. Relaciona cada planeta con su descripción
Tipo: relacionar
- Marte = El planeta rojo
- Saturno = Tiene grandes anillos

5. Ordena del más cercano al más lejano
Tipo: ordenar
- Mercurio
- Venus
- Tierra

6. ¿Cómo se llama el satélite de la Tierra?
Tipo: escribir
* Luna
* La Luna

7. ¿Qué planeta te gustaría visitar?
Tipo: encuesta
- Marte
- Saturno
```

Verdadero/falso y varias correctas se detectan solos. Las imágenes de «Relacionar» se añaden después en el editor.

## Archivos

| Archivo | Para qué sirve |
|---|---|
| `index.html`, `styles.css` | La página y su aspecto |
| `js/ambient.js` | Música, fondos, mascota y ambientaciones |
| `js/app.js` | Pantallas y lógica de las partidas |
| `js/fb.js` | Conexión con Firebase |
| `js/config.js` | **Configuración**: datos de Firebase y correos del profesorado |
| `firestore.rules` | Reglas de seguridad para pegar en Firebase |

## Puesta en marcha (una sola vez)

1. Crear un proyecto en [Firebase](https://console.firebase.google.com) (plan gratuito Spark).
2. **Authentication** > Comenzar > Google > Habilitar. En *Configuración > Dominios autorizados*, añadir el dominio donde se publique la app (por ejemplo `usuario.github.io`).
3. **Firestore Database** > Crear base de datos (ubicación `eur3`, modo producción). En la pestaña **Reglas**, pegar `firestore.rules` y publicar.
4. **Configuración del proyecto** > Tus apps > icono web `</>` > registrar la app y copiar el objeto `firebaseConfig` en `js/config.js`.
5. Poner los correos del profesorado en `js/config.js` y en `firestore.rules`.
6. Publicar con GitHub Pages (Settings > Pages > Deploy from a branch > `main` / root).

## Límites conocidos

- Las imágenes se guardan dentro del quiz: un quiz no puede pasar de ~1 MB (unas 15 imágenes medianas).
- Canciones propias: mp3 o m4a de hasta 10 MB, guardadas en Firestore en trozos (Firebase Storage necesita plan de pago). Suenan solo en la pantalla del profesor.
