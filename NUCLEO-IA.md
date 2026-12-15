# Contrato propuesto: Núcleo IA · API local v1

Trazo 1.9 es cliente de un **tercer programa independiente**. El Núcleo IA posee los archivos GGUF y el motor llama.cpp, carga una sola instancia del modelo, administra una cola compartida, cancelación e inactividad. Tiza, Trazo y futuros programas son clientes. El núcleo no requiere que una de esas aplicaciones permanezca abierta. Este documento define el contrato que debe implementar el núcleo; **no afirma que el servidor ya exista**.

## Descubrimiento

El Núcleo IA escribe atómicamente un JSON en la carpeta de datos de aplicaciones del usuario, bajo `Nucleo IA/connection.json` (Windows: `%APPDATA%\Nucleo IA\connection.json`). Ejemplo:

```json
{
  "protocol": 1,
  "baseUrl": "http://127.0.0.1:53127/v1",
  "token": "<clave local aleatoria de sesión, mínimo 16 caracteres>",
  "model": "qwen3"
}
```

El puerto es variable. El campo `model` es opcional; alternativamente se acepta `port` en lugar de `baseUrl`. El fichero debe tener permisos del usuario, nunca distribuirse como recurso público y eliminarse al detener el núcleo. Rotar la clave al reiniciar. Trazo vuelve a leer el fichero antes de cada petición. El usuario también puede elegir otro archivo de descubrimiento o configurar una URL y clave manualmente; las claves manuales se guardan cifradas con el almacén seguro del sistema.

## API

- Escuchar solo en `127.0.0.1`. No abrir a la red LAN, ni habilitar CORS para páginas web. Autorización obligatoria: `Authorization: Bearer <token>`. El cliente incluye `X-Nucleo-Client: Trazo` para diagnóstico, no como credencial.
- `GET /v1/models`: formato compatible con OpenAI, por ejemplo `{"data":[{"id":"qwen3"}]}`. Debe responder sin necesidad de una inferencia; anunciar el modelo configurado, incluso si está descargado pero todavía no se ha cargado.
- `POST /v1/chat/completions`: acepta `model`, `messages`, `temperature`, `max_tokens`, `stream:false`. Devuelve `{"choices":[{"message":{"content":"..."},"finish_reason":"stop"}]}`.
- El servidor inicia su único motor cuando llega una generación y serializa las solicitudes de las aplicaciones. El cliente cancela su conexión HTTP al cancelar o cerrar; el servidor debe cancelar la solicitud correspondiente, no las demás. El servidor libera el modelo tras 5 minutos sin solicitudes en ejecución o pendientes. Códigos 401/403 para autorización, 429/503 para ocupado/no disponible.
- El núcleo debe reutilizar los modelos instalados, ofrecer selección y autorización del motor desde su propia interfaz, y gestionar su ciclo de vida. Los clientes no arrancan procesos llama.cpp, no acceden al GGUF y no apagan el motor al cerrar.

## Privacidad y compatibilidad

Trazo envía el tipo de recurso y el tema que el docente escribe, como mensajes de chat. No envía el tablero, datos de estudiantes ni archivos. La UI valida el JSON producido antes de insertar objetos editables. No sigue redirecciones ni permite direcciones remotas. La API definitiva del núcleo se debe probar con los dos clientes reales antes de declarar la interoperabilidad lista.
