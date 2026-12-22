# Autenticación con Auth0

Auth0 gestiona usuarios y contraseñas. La API valida el *access token*, lee el rol del usuario y lo traduce a permisos. No guarda credenciales ni necesita el *Client Secret*.

La gestión de roles de Auth0 figura como función de pago, así que el rol se guarda en `app_metadata` y una Action lo copia al token:

```
app_metadata (Auth0) -> Action al iniciar sesión -> payload del token -> API: rol -> permisos
```

## Roles

Los permisos de cada rol se definen en `src/middlewares/auth.middleware.ts` (`ROLE_PERMISSIONS`).

| Permiso | `admin` | `manager` | `sales` |
|---|---|---|---|
| Ver el catálogo (público) | Sí | Sí | Sí |
| `create:products` | Sí | Sí | No |
| `update:products` | Sí | Sí | No |
| `delete:products` | Sí | No | No |
| `read:metrics` | Sí | No | No |
| `manage:users` | Sí | No | No |

El rol se escribe en minúsculas. Si falta o no es uno de los tres, el usuario puede identificarse pero no tiene permisos.

## Configuración en Auth0

1. **Crear la API.** En `Applications > APIs > Create API`:
   - Name: `Northwind API`
   - Identifier: `https://northwind-api` (no se puede cambiar después; no hace falta que exista como web)
   - Signing Algorithm: `RS256`

   No hace falta activar RBAC ni crear permisos en Auth0.

2. **Crear la Action.** En `Actions > Library`, crear una Action desde cero con el trigger `Login / Post Login`, pegar este código y pulsar `Deploy`:

   ```js
   exports.onExecutePostLogin = async (event, api) => {
     const role = event.user.app_metadata?.role;
     if (role) {
       api.accessToken.setCustomClaim("https://northwind-api/role", role);
     }
   };
   ```

3. **Activarla.** En `Actions > Triggers > post-login`, arrastrar la Action al flujo y pulsar `Apply`. Sin este paso no se ejecuta.

4. **Crear un usuario y darle un rol.** En `User Management > Users`, abrir el usuario y guardar esto en `app_metadata` (no en `user_metadata`, que no es adecuado para roles):

   ```json
   { "role": "manager" }
   ```

5. **Crear la aplicación para iniciar sesión.** En `Applications > Applications > Create Application`, con nombre `Northwind Swagger` y tipo **Single Page Application**. En sus ajustes, poner y guardar:
   - Allowed Callback URLs: `http://localhost:3000/docs/oauth2-redirect.html`
   - Allowed Logout URLs: `http://localhost:3000/docs/`
   - Allowed Web Origins: `http://localhost:3000`

   Si la API usa otro puerto, cambiarlo también aquí.

   En la pestaña `Organizations` de la aplicación, el tipo de usuarios debe ser **Individuals**: este proyecto no usa organizaciones.

6. **Permitir que esa aplicación use la API.** En `Applications > APIs > Northwind API`, pestaña `Application Access`, editar `Northwind Swagger` y conceder el acceso de usuario (*User Access*). No hace falta el acceso de cliente (*Client Access*), que es para procesos sin usuario.

7. **Completar el `.env`** y reiniciar la API:

   ```
   AUTH0_DOMAIN=dev-abc123.us.auth0.com
   AUTH0_AUDIENCE=https://northwind-api
   AUTH0_SWAGGER_CLIENT_ID=el Client ID del paso 5
   ```

   `AUTH0_DOMAIN` es el campo *Domain* de la aplicación, sin `https://` ni rutas. No es la URL de la Management API (`.../api/v2/`). El Client ID es público; el *Client Secret* no se usa.

## Iniciar sesión

1. Abrir `http://localhost:3000/docs` y pulsar `Authorize`.
2. En `auth0`, dejar `client_secret` vacío y pulsar `Authorize`: se abre el login de Auth0.
3. Ejecutar `GET /api/v1/me`. Devuelve el usuario tal como lo ve la API:

```json
{
  "user": {
    "sub": "auth0|...",
    "role": "manager",
    "permissions": ["create:products", "update:products"],
    "employee": null
  }
}
```

Swagger usa el flujo *Authorization Code con PKCE*: recibe un código de un solo uso y lo cambia por el token, sin necesitar ningún secreto en el navegador.

### Vincular el usuario con un empleado

`employee` es `null` hasta que un `admin` ejecuta `PUT /api/v1/admin/users/{id}/employee` con el `sub` del usuario y el número de empleado (1 a 9 en Northwind). El vínculo se guarda en la tabla `AppUsers`.

## Cerrar sesión

Hay tres sitios donde existe la sesión, y cada uno se cierra aparte:

| Dónde | Cómo se cierra |
|---|---|
| En la API: el token | `POST /api/v1/logout`: ese token deja de valer al instante |
| En Auth0: recuerda al usuario en el navegador | Abrir el `logoutUrl` que devuelve la petición anterior |
| En Swagger: guarda el token en la página | `Authorize > Logout`. Por sí solo **no** anula el token |

## Retirar el acceso a un usuario

`POST /api/v1/admin/users/{id}/revoke` (solo `admin`) anula todos los tokens que tenga el usuario. Según lo que se busque:

| Objetivo | Pasos |
|---|---|
| Aplicar ya un cambio de rol | Cambiar `app_metadata` y después revocar |
| Impedir que vuelva a entrar | Bloquear al usuario en Auth0 (`Block`) y después revocar |

El orden importa: si se revoca antes, el usuario podría conseguir otro token con los datos antiguos.

Las revocaciones se guardan en Redis: la huella SHA-256 del token al cerrar sesión, o la hora de la revocación si es un usuario entero. Caducan solas. Si Redis no responde, las rutas privadas devuelven 503 para no dar paso a un token revocado; el catálogo sigue funcionando.

## Si algo falla

| Síntoma | Revisar |
|---|---|
| "Client is not authorized to access resource server" | El acceso de usuario del paso 6 |
| "Client requires organization membership" | Pestaña `Organizations` de la aplicación: elegir `Individuals` |
| "Service not found" | Que exista la API con el Identifier `https://northwind-api` |
| Auth0 muestra "Callback URL mismatch" | Allowed Callback URLs, incluido el puerto |
| El login termina, pero Swagger no obtiene el token | Allowed Web Origins y que el tipo sea Single Page Application |
| `GET /api/v1/me` responde 401 | Que el Identifier de la API sea igual a `AUTH0_AUDIENCE` |
| `role` sale `null` | Que la Action esté desplegada y en el flujo, que el rol esté en `app_metadata` y que la sesión sea posterior al cambio |

## Respuestas

| Situación | Código |
|---|---|
| Sin token, caducado, alterado, revocado, o de otro emisor o audiencia | 401 |
| Token válido sin el permiso necesario | 403 |
| Redis no responde | 503 en rutas privadas |
| Falta `AUTH0_DOMAIN` o `AUTH0_AUDIENCE` | 500 en rutas privadas; el catálogo sigue funcionando |

Los cambios de rol se aplican en el siguiente token que se emita, no en los ya emitidos, salvo que se revoquen.
