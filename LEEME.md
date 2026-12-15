# Inicio de proyectos · Trazo 1.11.0

Trazo abre una pantalla de inicio con todos tus proyectos. El logotipo devuelve al Home después de guardar el tablero. Puedes crear, abrir, buscar, filtrar por carpeta, ordenar, marcar favoritos, duplicar, archivar, restaurar y eliminar desde la papelera; también importar proyectos JSON y hacer/restaurar copias de biblioteca. Recientes muestra hasta 12 y Todos muestra los activos. Las tarjetas indican nombre, formato y fecha; usan iconos de tipo de lienzo, no capturas de contenido. El Home comparte la biblioteca existente y mantiene el actualizador accesible. Regresar al editor no crea una copia del proyecto.

---

# Trazo 1.11.0 · Dimensiones y documentos portables

- Pulsa el icono de dimensiones (rectángulo con marcas de regla), o Ver → Dimensiones del espacio de trabajo. Elige lienzo infinito, tamaño personalizado, A3/A4/A5, carta/legal, 16:9, 4:3 o cuadrado. Cambia unidad (px, mm, cm, pulgadas), orientación y posición. Vista previa y ajuste al contenido. Las dimensiones se guardan por tablero y se conservan en copias JSON y biblioteca.
- Los elementos exteriores siguen visibles/editables: no se mueven ni eliminan al cambiar el formato. El límite aparece en la mesa y minimapa; las exportaciones completas PNG/SVG/PDF se recortan a la hoja. PNG tiene el tamaño exacto en píxeles; las medidas físicas se convierten a píxeles lógicos a 96 ppp y se redondean. Exportar selección y PDF por marcos conserva sus propias dimensiones.
- Exportar → Exportar PDF estático crea un archivo PDF local directamente, con fondo blanco (o el fondo del marco), imágenes de alta calidad y una página por hoja; PDF por marco crea un documento multipágina. No depende del diálogo de impresión, no contiene interacciones ni texto seleccionable; el SVG conserva vectores y la copia JSON conserva edición. La impresión sigue disponible por separado. Límite: 100 páginas por PDF y 200 MB; para lienzos infinitos extremadamente grandes se reduce el tamaño físico de salida para mantener compatibilidad.
- Se mantienen la identidad monocroma, el núcleo IA, las actualizaciones y los datos de versiones anteriores.

---

# Trazo 1.10.1 · Interfaz monocroma

- Barra superior reorganizada en cinco grupos: edición, navegación/organización, aula/presentación, IA/intercambio y aplicación.
- Iconos SVG de trazo redondeado de 1.8 px, mismo tamaño y un solo color según el modo claro u oscuro. Se elimina la mezcla de emoji, símbolos y colores en las barras principales.
- Una sola fila de acciones, con desplazamiento horizontal en pantallas estrechas. Estados activos con fondo y borde, no con un color distinto de icono. El temporizador conserva su icono durante la cuenta regresiva; los avisos y contadores se mantienen.
- Se conserva el núcleo IA compartido de 1.10.0, los tableros y el actualizador. Pruebas de estructura y de la barra en Electron.

---

# Trazo 1.10.0 · Núcleo IA compartido

Trazo y Tiza 2.12 o posterior utilizan un único núcleo de IA independiente. Se inicia al generar, reutiliza el motor llama-server y el archivo GGUF ya instalados, atiende una solicitud a la vez y libera memoria después de cinco minutos sin uso. No se requiere abrir Tiza ni habilitar su permiso anterior. Los modelos y los tableros no se mueven ni se descargan de nuevo.

1. Si ya seleccionaste el motor y el modelo en Trazo, conserva esa configuración.
2. Si no, abre ✦ → Detectar IA instalada → Usar estos archivos. Se busca en %APPDATA%\Planeador Docente\ia-local. También puedes elegir directamente el ejecutable y el GGUF que ya tienes.
3. Genera un borrador y revísalo antes de insertarlo. Mientras Tiza genera, Trazo espera en la cola. Puedes cancelar tu solicitud sin cancelar la de Tiza.
4. Liberar motor si está inactivo no interrumpe solicitudes ajenas.

Se conserva además la corrección del actualizador de 1.9.0: redirecciones HTTPS verificadas, recuperación desde la API oficial de GitHub y selección del instalador descargado desde el navegador con verificación de tamaño y SHA-256. La implementación del cliente de descubrimiento propuesta en 1.9.0 se sustituye por el cliente bajo demanda incluido en ambas aplicaciones; no es necesario introducir URL ni clave manual.

Se mantiene el appId, el perfil local y los datos de Pizarra Local/Trazo. Actualiza ambas aplicaciones: las versiones antiguas pueden seguir iniciando su propio motor. Las versiones de escritorio comparten el componente descrito en [NUCLEO-IA.md](NUCLEO-IA.md). El acceso solo es local al perfil del usuario y no hay servicio de Windows permanente. Los ejecutables todavía no están firmados.

---

## Actualizaciones desde el programa

Instala o ejecuta 1.6.0 una vez para habilitar la función; versiones anteriores no tienen este actualizador. En Windows, Pizarra consulta automáticamente el repositorio oficial al iniciar y cada seis horas, sin interrumpir el trabajo, incluyendo versiones preliminares publicadas con etiquetas numéricas. El icono ⇪ avisa de una nueva versión; también se puede buscar en Ayuda → Buscar actualizaciones. Descarga el instalador completo dentro de la aplicación. Se comprueban tamaño y SHA-256 publicados por GitHub y se vuelve a verificar antes de instalar. Requiere confirmación, guarda el tablero y detiene la sala Wi-Fi antes de lanzar el instalador. No se instala silenciosamente. En modo portable se guarda el nuevo ejecutable en una ubicación elegida; hay que abrirlo manualmente. La consulta y descarga requieren Internet. Los binarios todavía no llevan firma de código de Windows; la verificación SHA-256 no equivale a una firma del fabricante.

---

# Pizarra Local 1.5.0 · Aula conectada (preliminar)

## Sala Wi-Fi (escritorio)

1. Abre un tablero sin datos sensibles y pulsa el icono 📡 o Ver → Sala Wi-Fi.
2. Selecciona la red privada que comparte el aula. Puedes permitir aportes o usar solo lectura.
3. Inicia la sala y comparte el enlace completo con los estudiantes. Pueden abrirlo en un navegador de celular, tablet o PC en la misma subred, sin instalar nada ni conectarse a Internet.
4. La vista del tablero visible se actualiza aproximadamente cada 3 segundos. El docente revisa los aportes y puede incorporarlos como notas editables o descartarlos.
5. Finaliza la sala desde el panel o el indicador de sesión. También se detiene al cambiar de tablero, cerrar la app o al caducar (3 horas).

**Privacidad:** no se comparte el escritorio ni la biblioteca completa, solo una imagen JPEG del contenido visible del tablero actual. No se envían objetos ocultos ni comentarios. El enlace contiene un token aleatorio; HTTP no cifra el tráfico, así que usa una red de confianza y no incluyas datos personales. Los participantes que recibieron una imagen podrían conservarla. No abras puertos en el router. Si Windows solicita autorización de firewall, permite la aplicación solo en redes privadas. Redes escolares con aislamiento entre clientes pueden impedir la conexión. No es coedición simultánea del lienzo: es una vista compartida con aportes de texto moderados.

## Banco de plantillas propias

En el menú Plantillas → Mis plantillas, guarda una selección o el tablero visible, inserta recursos en otra clase, renombra, exporta, importa o elimina plantillas. Se conservan imágenes, grupos y conexiones internas, se generan nuevos identificadores y se desbloquean los objetos copiados. No se copian comentarios ni capas ocultas. El banco usa una base local independiente: exporta las plantillas importantes por separado. Límite de 100 plantillas, 40 MB y 10.000 objetos por plantilla.

## Alcance de esta etapa

Incluye sala local moderada y plantillas reutilizables. La IA local, APK Android, coedición multiusuario, grabación y exportación PPTX siguen pendientes. Se añadieron pruebas de red HTTP, permisos, límites de entrada, aislamiento de sesión y clonación de plantillas.

---

# Pizarra Local 1.4.1

## Menú contextual (1.4.1)

Clic derecho sin arrastrar abre un menú según el lugar: lienzo, objeto, selección múltiple, imagen, conector, recorte o presentación. Mantén y arrastra el botón derecho para mover el lienzo. También puedes abrirlo con Mayús+F10 y navegar con flechas; Esc lo cierra. Permite copiar, cortar, pegar en el punto, duplicar, eliminar, ordenar, agrupar, bloquear, ocultar, girar, alinear, editar, insertar objetos o comentarios, y exportar. Los objetos copiados conservan sus datos en el portapapeles interno; si el navegador no permite leer el portapapeles del sistema, usa Ctrl+V. Las capas ocultas pueden mostrarse desde Capas.

### Novedades de 1.4.0

Pizarra infinita, 100 % local, para educación y organización visual.

## Novedades

- Biblioteca: carpetas y etiquetas, búsqueda sin tildes, favoritos, archivados y papelera. Los tableros se pueden restaurar; eliminar definitivamente exige confirmación.
- Copia completa de la biblioteca en JSON y restauración como copias nuevas. Puntos de restauración automáticos (aproximadamente cada 15 minutos de uso con guardado) y manuales; retención de 8 automáticos y 20 manuales por tablero. El historial requiere IndexedDB. Las copias manuales deben guardarse fuera de la aplicación para protegerse ante un fallo de disco.
- Historial de edición incremental y guardado con confirmación de transacción; la app de escritorio intenta guardar antes de salir.
- Capas: buscar, seleccionar, nombrar, ocultar, bloquear y cambiar orden. Los marcos se dibujan al fondo y los comentarios sobre los objetos.
- Menú educativo: cuadrícula, papel rayado, pentagrama, fondo liso; modelos editables de regla (unidades del lienzo), transportador, plano cartesiano, fracciones, tabla, plan de clase y método científico.
- Presentación: láser, foco visual y anotación persistente.
- Importación PDF: selección de páginas (hasta 100 por operación), progreso y cancelación. Las páginas siguen siendo imágenes; la exportación por marco es PDF rasterizado mediante impresión. SVG sigue disponible como exportación vectorial.
- Controles de mouse/touchpad y atajos de herramientas personalizables. Ajustes de interfaz para pantallas pequeñas.

## Actualización y compatibilidad

Antes de actualizar, exporta tus tableros desde la versión anterior. El almacenamiento de IndexedDB se migra de versión 1 a 2 sin borrar la tienda de tableros. La versión de escritorio y la de navegador conservan almacenes separados. No se promete compatibilidad de retroceso con 1.3 tras la migración; usa las copias JSON.

Para usar la edición HTML, conserva index.html, core.js, features.js y la carpeta vendor juntos. Para escritorio, descarga el instalador o la versión portable desde Releases/Actions. La app no requiere Internet para editar. Los instaladores no están firmados.

## Construcción y pruebas

`npm ci`, `npm test`, `npm start`, `npm run dist:win`. También existen scripts para macOS y Linux, sin instaladores multiplataforma verificados en esta versión.

## Alcance

No incluye colaboración Wi-Fi, IA, Android, exportación PowerPoint, grabación, pluma Bézier editable ni todas las mejoras del plan 2.0. No sustituye un respaldo externo. PDF.js se conserva en la versión existente con evaluación deshabilitada al abrir PDFs; está pendiente actualizar y auditar las dependencias.

---

# Pizarra Local 1.3

Pizarra infinita estilo Miro, 100 % local.

## Cómo usarla

| Opción | Qué hacer |
|---|---|
| **Windows** | Ejecuta `PizarraLocal-1.3.0-portable.exe`. No necesita instalación. Windows SmartScreen puede avisar porque la app no está firmada: pulsa *Más información → Ejecutar de todas formas*. |
| **Navegador** | Abre `index.html` con doble clic en Chrome, Edge o Firefox. |

La app de escritorio y el navegador guardan los tableros por separado. Para pasar tableros de uno a otro, usa *Guardar copia (.json)* e *Importar*.

## Generar la app tú mismo (Windows, macOS o Linux)

Necesitas [Node.js](https://nodejs.org) 18 o superior. En esta carpeta:

```bash
npm install
```

```bash
npm start          # probar sin empaquetar
npm run dist       # crea el instalador para tu sistema en la carpeta dist/
```

- En Windows, `npm run dist` crea además un instalador (`Pizarra Local Setup.exe`).
- En macOS crea un `.dmg`. Como no está firmado, la primera vez ábrelo con clic derecho → *Abrir*.

## Novedades de la 1.3

- **Texto enriquecido** en notas, formas y textos. Al editar aparece una barra de formato para poner en negrita, cursiva, subrayado, tachado o color **solo una parte del texto**, y para crear **listas con viñetas, numeradas o de tareas (☐/☑)**. Las casillas se marcan con un clic, incluso sin entrar a editar.
- **Recortar imágenes**: doble clic en la imagen (o *✂ Recortar* en el panel), arrastra los bordes y pulsa Enter. El recorte se puede quitar en cualquier momento sin perder la imagen original.
- **Insertar PDF**: cada página se añade como imagen. Se puede arrastrar el archivo, pegarlo o usar el botón de imagen.
- **Copiar formato** (pintor): `Ctrl+Alt+C` o *🖌 Copiar formato* y luego clic en otro elemento (Shift+clic para varios). `Ctrl+Alt+V` pega el formato en lo seleccionado.

> Si usas la versión de navegador (`index.html`), mantén la carpeta `vendor/` junto al archivo: contiene el lector de PDF.

## Novedades de la 1.2

- **Tipografías**: elige la fuente de notas, formas, textos y conectores desde el panel. Incluye las fuentes habituales instaladas y el botón *Cargar todas las fuentes de mi equipo* para usar cualquier fuente del sistema (Chrome, Edge y la app de escritorio). También puedes escribir el nombre de una fuente instalada.
- **Más opciones de texto**: subrayado, tachado, alineación vertical (arriba, en medio, abajo) y botones A−/A+.
- **El texto se ajusta a la nota o forma**: en «Auto (llenar)» ocupa todo el espacio y crece al agrandar la nota; con un tamaño fijo se reduce solo si no cabe, así que nunca se sale. Las palabras muy largas se parten solo si hace falta.

## Novedades de la 1.1

- **Rotación**: asa redonda encima de la selección (Shift = saltos de 15°; se ajusta sola a 0°/90°). También desde el panel: deslizador, ↺ 90°, ↻ 90° y *Enderezar*. Funciona con notas, formas, texto, imágenes, sellos y dibujos, también con varios elementos a la vez.
- **Comentarios** (tecla `C`): clic en cualquier sitio para abrir un hilo. Admite respuestas, autor con avatar, marcar como resuelto o reabrir, y borrar mensajes. Si sueltas el comentario sobre un elemento, se mueve con él. El panel 💬 lista todos los hilos y el contador marca los pendientes. Los comentarios no salen en las exportaciones.
- **App de escritorio** con menú en español. Los enlaces se abren en el navegador del sistema y al exportar se pregunta dónde guardar.

## Descargas automáticas (GitHub Actions)

- **Cada cambio en `main`** compila la app para Windows: instalador (`Pizarra Local Setup.exe`) y versión portátil (`PizarraLocal-…-portable.exe`). Los archivos aparecen en la pestaña **Actions**, dentro de la ejecución, en el apartado *Artifacts*.
- **Para publicar una versión** con enlaces de descarga permanentes: ve a **Releases → Draft a new release**, escribe una etiqueta nueva (p. ej. `v1.3.0`) y pulsa **Publish release**. Unos 10 minutos después, los instaladores aparecen adjuntos a la release.
