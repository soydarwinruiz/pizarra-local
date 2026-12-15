# Trazo 1.9.0 · Núcleo IA y actualización fiable

- **Actualizador corregido.** Se usa la pila HTTP de Node.js en lugar de depender de Response.url de Electron, que no es fiable. Se comprueba cada redirección HTTPS y se intenta la API oficial de activos de GitHub si falla el enlace directo. Se conserva SHA-256 y tamaño. Si ambas rutas fallan, puedes abrir la descarga en el navegador y seleccionar el archivo descargado para verificarlo dentro de Trazo. Nunca se ejecuta un archivo sin verificación y confirmación.
- **Una sola IA compartida.** Trazo funciona como cliente del Núcleo IA independiente. El motor y el modelo se configuran allí, no en Trazo. Conecta desde ✦ Núcleo IA: detectar servicio, seleccionar su JSON de conexión o introducir dirección local y clave. No arranca ni apaga llama.cpp. Cerrar Trazo no apaga el servicio; cancelar aborta solo su petición. Se mantienen los recursos editables y su vista previa.
- **Contrato del núcleo:** [NUCLEO-IA.md](NUCLEO-IA.md) define el protocolo propuesto de descubrimiento y API compatible con OpenAI. El servidor del núcleo es un proyecto independiente; falta validar la integración con su implementación real. Las pruebas de Trazo usan un servidor HTTP local simulado.
- **Migración:** no se eliminan los archivos de modelos ni la configuración IA anterior. El actualizador nuevo llega instalando 1.9.0; si la versión anterior no consigue descargar, abre Releases en el navegador e instala manualmente el ejecutable oficial de Trazo 1.9.0 una vez. Se mantiene la carpeta de datos y appId.

---

# Trazo 1.8.0 · Identidad gráfica y configuración de IA

Trazo es la nueva identidad de Pizarra Local: marca, símbolo T con ramas, colores azul índigo y azul oscuro, logo del editor, icono de Windows, acceso directo, pantalla Acerca de, y sala Wi-Fi. El nombre técnico del repositorio y los identificadores de datos JSON/IndexedDB se mantienen.

## Seleccionar la IA

1. Abre el panel ✦ y pulsa **Detectar IA instalada**. Busca el motor y los modelos en la carpeta habitual de Tiza, aunque Tiza esté cerrado.
2. Si falta un archivo, pulsa **Elegir llama-server…** o **Elegir archivo .gguf…**. Pueden estar en carpetas distintas. En Tiza, el modelo suele estar en `%APPDATA%\Planeador Docente\ia-local\archivos` y el motor en la carpeta hermana `motor-b12815`. Al elegir una de esas carpetas, Trazo busca también en la carpeta raíz.
3. Revisa ambas rutas, pulsa **Usar estos archivos** y autoriza únicamente un motor de confianza. La selección queda guardada. Si se detecta una cabecera incorrecta o un archivo incompleto, se explica el motivo. La detección no equivale a verificar todo el contenido del modelo: si no existe un GGUF completo, se necesita localizarlo o descargarlo.
4. Genera un borrador. Trazo no necesita Tiza abierto. Puede consumir RAM adicional si ambos cargan el modelo.

## Migración y actualización

Se mantiene el appId `local.pizarra.app` y el perfil de datos de Pizarra Local, con sus tableros, plantillas y configuración. Haz una copia externa de tus datos antes de actualizar. La versión 1.8.0 publica instalador y portable con los nombres nuevos Trazo y los dos nombres antiguos como copias de transición para que los actualizadores 1.6 y 1.7 puedan reconocerla. Después de instalarla, el actualizador reconoce los nombres nuevos. Los ejecutables aún no están firmados.

---

# Trazo (Pizarra Local 1.7.0) · IA independiente

## Reutilizar un modelo instalado

En Windows, abre el icono ✦, **Buscar carpeta de IA…** y selecciona la carpeta raíz que contiene el ejecutable llama-server.exe y un modelo .gguf. Si ya instalaste la IA en Tiza, normalmente es `%APPDATA%\Planeador Docente\ia-local` (no es necesario abrir Tiza). Se buscan los archivos en las subcarpetas hasta cuatro niveles. Elige el motor y modelo y autoriza su uso; usa solo archivos de confianza. No se descarga, copia, mueve ni borra ningún modelo. El programa inicia su propio servidor llama.cpp en 127.0.0.1, con una clave aleatoria y una solicitud a la vez, y lo apaga al cerrar o tras cinco minutos sin uso. Se conserva la selección en la carpeta de datos de la pizarra. Se requiere un motor compatible con las opciones de llama.cpp b12815 y un modelo de chat GGUF; no basta un ZIP o un modelo suelto sin motor. Si Tiza también tiene el modelo cargado, puede consumirse memoria adicional: cierra Tiza si es necesario. La detección verifica la estructura y cambios de archivos, no certifica la autenticidad del ejecutable seleccionado.

## Nombre visible

Trazo es el nombre visible inicial propuesto. Cámbialo desde Ayuda → Nombre visible de la aplicación; se guarda en este equipo. El identificador de instalación, el nombre de los ejecutables, el repositorio de actualizaciones y las bases de datos conservan los nombres anteriores para no romper las actualizaciones ni desplazar los tableros. El nombre completo del instalador y del acceso directo se mantiene hasta confirmar una marca definitiva.

---

# Pizarra Local 1.6.0 · IA de Tiza y actualizaciones

## Usar la IA que ya tienes instalada en Tiza

Requiere Tiza 2.10.1 o posterior con su modelo local instalado. Abre Tiza, desbloquéalo y activa **Ayuda → Compartir IA local con Pizarra Local**. En Pizarra Local pulsa ✦ (IA local de Tiza), comprueba la conexión, elige mapa mental, diagrama de flujo, actividad o plan de clase, escribe el tema y genera un borrador. Revisa antes de insertar. Los nodos, marcos y conexiones son objetos editables, no imágenes.

Se usa la instancia de llama.cpp de Tiza y el mismo modelo Qwen3, sin volver a descargarlo, sin Internet y sin enviar el tablero, nombres de estudiantes ni información académica. Solo se envía el tema introducido. Tiza debe estar abierto y el permiso activo. Una solicitud a la vez; se puede cancelar. La IA puede cometer errores.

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
