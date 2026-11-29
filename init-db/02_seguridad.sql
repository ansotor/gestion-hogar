-- ============================================================================
-- gestion-hogar · 02 · Roles, permisos y login
--
-- Roles:
--   authenticator  -> único rol con el que se conecta PostgREST. No tiene
--                     permisos propios: cambia al rol que indique el token.
--   web_anon       -> peticiones SIN token. Solo puede llamar a api.login.
--   app_usuario    -> peticiones con token válido. Lee y escribe en api.*
--   automatizacion -> rol con contraseña para n8n. Mismos permisos que app_usuario.
--
-- Las contraseñas se asignan en 04_credenciales.sh a partir del .env.
-- ============================================================================

CREATE ROLE web_anon NOLOGIN;
CREATE ROLE app_usuario NOLOGIN;
CREATE ROLE authenticator LOGIN NOINHERIT;
CREATE ROLE automatizacion LOGIN;

GRANT web_anon, app_usuario TO authenticator;
GRANT app_usuario TO automatizacion;

-- Nadie fuera del propietario toca el esquema privado.
REVOKE ALL ON SCHEMA auth FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA auth FROM PUBLIC;

-- Por defecto PostgreSQL deja ejecutar cualquier función a todo el mundo.
-- Lo quitamos para que web_anon solo pueda llamar a lo que se le dé.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA api FROM PUBLIC;

GRANT USAGE ON SCHEMA api TO web_anon, app_usuario;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA api TO app_usuario;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA api TO app_usuario;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA api TO app_usuario;

-- Cualquier tabla, vista o función que se cree en el futuro dentro de "api"
-- (módulos nuevos) queda disponible al instante para el usuario autenticado,
-- pero NO para peticiones anónimas.
ALTER DEFAULT PRIVILEGES IN SCHEMA api
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_usuario;
ALTER DEFAULT PRIVILEGES IN SCHEMA api
  GRANT USAGE, SELECT ON SEQUENCES TO app_usuario;
-- (La retirada a PUBLIC tiene que ser global: por esquema solo se puede añadir.)
ALTER DEFAULT PRIVILEGES
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA api
  GRANT EXECUTE ON FUNCTIONS TO app_usuario;

-- ---------------------------------------------------------------------------
-- JWT (HS256) firmado dentro de PostgreSQL con pgcrypto
-- ---------------------------------------------------------------------------

CREATE FUNCTION auth.base64url(datos bytea) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT translate(encode(datos, 'base64'), E'+/=\n', '-_');
$$;

CREATE FUNCTION auth.firmar_jwt(carga json) RETURNS text
LANGUAGE plpgsql STABLE
SET search_path = auth, public, pg_temp AS $$
DECLARE
  secreto  text;
  cabecera text := auth.base64url(convert_to('{"alg":"HS256","typ":"JWT"}', 'utf8'));
  cuerpo   text := auth.base64url(convert_to(carga::text, 'utf8'));
BEGIN
  SELECT valor INTO STRICT secreto FROM auth.secretos WHERE clave = 'jwt_secret';
  RETURN cabecera || '.' || cuerpo || '.' ||
         auth.base64url(hmac(cabecera || '.' || cuerpo, secreto, 'sha256'));
END $$;

-- ---------------------------------------------------------------------------
-- Endpoints de sesión
--   POST /rpc/login  {"usuario":"aitor","clave":"..."}  -> {"token":"...","expira":"..."}
--   GET  /rpc/yo     (con token)                         -> {"usuario":"aitor"}
-- ---------------------------------------------------------------------------

CREATE FUNCTION api.login(usuario text, clave text) RETURNS json
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = auth, public, pg_temp AS $$
DECLARE
  u       auth.usuarios;
  dias    integer;
  expira  timestamptz;
BEGIN
  SELECT * INTO u FROM auth.usuarios
   WHERE auth.usuarios.usuario = lower(login.usuario) AND activo;

  IF u.usuario IS NULL OR u.clave_hash <> crypt(login.clave, u.clave_hash) THEN
    PERFORM pg_sleep(1);  -- frena los intentos por fuerza bruta
    RAISE EXCEPTION 'Usuario o contraseña incorrectos'
      USING ERRCODE = '28P01', HINT = 'Revisa tus credenciales';
  END IF;

  SELECT s.valor::integer INTO dias
    FROM auth.secretos s WHERE s.clave = 'jwt_dias_validez';
  expira := now() + make_interval(days => COALESCE(dias, 30));

  RETURN json_build_object(
    'token', auth.firmar_jwt(json_build_object(
                'role',    u.rol,
                'usuario', u.usuario,
                'exp',     extract(epoch FROM expira)::bigint)),
    'expira', expira
  );
END $$;

CREATE FUNCTION api.yo() RETURNS json
LANGUAGE sql STABLE AS $$
  SELECT json_build_object(
    'usuario', current_setting('request.jwt.claims', true)::json ->> 'usuario');
$$;

-- Los CREATE FUNCTION anteriores ya heredan los privilegios por defecto
-- (app_usuario puede ejecutarlos). Solo falta abrir el login a anónimos.
REVOKE EXECUTE ON FUNCTION api.login(text, text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION api.login(text, text) TO web_anon, app_usuario;

-- Las funciones de auth no se exponen, pero tampoco deben ser ejecutables
-- por los roles de la API directamente.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA auth FROM PUBLIC;
