//! Servidor HTTP del hub.
//!
//! Hace dos trabajos que parecen uno solo:
//!
//! 1. **Sirve la app** a los dispositivos de la LAN. Esto no es comodidad, es
//!    la única forma de que funcione: un PWA cargado por HTTPS no puede hacer
//!    fetch a una IP local por HTTP (mixed content), y sin internet el teléfono
//!    ni siquiera llegaría a cargar la app. La caja tiene que ser el ORIGEN,
//!    no un respaldo al que se acude cuando falla la nube.
//!
//! 2. **Recibe documentos a imprimir** de cualquier dispositivo y los encola.
//!
//! Sobre la autenticación: hay un token que se genera en cada arranque y se
//! enseña en la pantalla de pairing. Es deliberadamente simple —no sustituye al
//! JWT de Supabase— porque su único trabajo es que un teléfono cualquiera de la
//! red del local no pueda mandar a imprimir. Sin internet no hay forma de
//! validar un JWT, y la caja no puede quedarse sin imprimir por eso.

use std::collections::HashSet;
use std::net::{IpAddr, SocketAddr};
use std::sync::Arc;

use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use tower_http::cors::CorsLayer;
use tower_http::services::{ServeDir, ServeFile};

use crate::hub::cola::{Cola, Recibo};
use crate::hub::dispositivos::Registro;
use crate::hub::documento::Documento;
use crate::hub::escpos;
use crate::hub::transporte::impresoras_instaladas;

pub struct EstadoHub {
    pub cola: Arc<Cola>,
    /// Segunda copia de las ventas que los dispositivos aún no han subido a
    /// Supabase. El hub sólo las guarda: nunca habla con la nube. Ver
    /// `respaldo.rs` para por qué eso no es una limitación sino la decisión.
    pub respaldo: Arc<crate::hub::respaldo::Respaldo>,
    /// Token de EMPAREJAMIENTO: el que va en el QR. No concede acceso por sí
    /// mismo; solo sirve para canjearlo por un token propio en `/hub/emparejar`.
    /// Así el QR puede quedarse pegado en la pared sin que una foto conceda
    /// acceso permanente.
    pub token: String,
    pub dispositivos: Registro,
    /// De quién es un PIN (0.3.9). Ver `pines.rs`.
    pub pines: crate::hub::pines::Pines,
    /// Sin turno abierto los teléfonos no imprimen (H32). Ver `pausa.rs`.
    pub pausa: crate::hub::pausa::Pausa,
    pub puerto: u16,
    pub ip_lan: Option<IpAddr>,
    /// `http://invventa-caja.local:3000`, y **sólo si el anuncio mDNS salió**.
    ///
    /// Es la dirección que no caduca: el DHCP puede cambiar la IP y dejar a
    /// todos los teléfonos sin hub a la vez, y ésta sigue valiendo. Funcionaba
    /// desde el 3.3 y no aparecía en ninguna pantalla — la sabía un `println!`
    /// que en release no lee nadie.
    ///
    /// `OnceLock` y no un campo normal porque el anuncio se levanta DESPUÉS del
    /// servidor (publicar un servicio que todavía no escucha es invitar a un
    /// teléfono a un puerto cerrado), o sea después de construir esto.
    ///
    /// Y va vacío si mDNS falló, que es lo importante: enseñar una URL que la
    /// red no resuelve es peor que no enseñar ninguna. El usuario la teclea, no
    /// funciona, y concluye que el hub está roto.
    pub url_nombre: std::sync::OnceLock<String>,
    pub version: String,
    /// Carpeta del build de React que se sirve a la LAN, y cuándo se compiló.
    ///
    /// Se expone a propósito. En `tauri dev` la VENTANA de la caja carga desde
    /// Vite —siempre al día— pero los teléfonos reciben `dist/`, que es lo que
    /// dejó el último `npm run build`. Cuando esas dos cosas se separan, el
    /// síntoma es desconcertante: la caja se comporta bien y el teléfono corre
    /// una versión vieja **sin dar ningún error**. Pasó de verdad el 5-ago y
    /// costó una vuelta entera de diagnóstico; por eso la fecha ahora se ve.
    pub web: Option<String>,
    pub web_ms: u128,
}

#[derive(Serialize)]
struct RespuestaSalud {
    ok: bool,
    servicio: &'static str,
    version: String,
    puerto: u16,
    ip_lan: Option<String>,
    cola: crate::hub::cola::Resumen,
    /// Ver `EstadoHub::url_nombre`. Va también por aquí porque la pantalla del
    /// hub se abre desde un teléfono tanto como desde la caja.
    url_nombre: Option<String>,
    web: Option<String>,
    web_ms: u128,
    /// Columnas del papel vigentes. Va aquí y no en una ruta propia porque la
    /// pantalla del hub ya pide `/salud` cada 5 s: un endpoint más sería una
    /// petición más para un dato que cabe en la que ya se hace.
    ancho_papel: usize,
    /// Sin turno abierto, los teléfonos no imprimen (H32). Va aquí para que
    /// la pantalla del hub lo enseñe sin una petición más.
    pausa: bool,
}

/// Determina la IP del equipo en la LAN abriendo un socket UDP "hacia" una
/// dirección externa. No se envía ni un byte: solo obliga al sistema a elegir
/// la interfaz de salida, que es exactamente la que ven los teléfonos. Es más
/// fiable que enumerar interfaces, donde hay que adivinar cuál es la buena
/// entre el wifi, el ethernet, el adaptador virtual de Docker y el de la VPN.
pub fn ip_lan() -> Option<IpAddr> {
    let sock = std::net::UdpSocket::bind("0.0.0.0:0").ok()?;
    sock.connect("8.8.8.8:80").ok()?;
    sock.local_addr().ok().map(|a| a.ip())
}

/// Token de sesión del hub. Sin dependencias de criptografía: no protege
/// dinero ni datos, solo evita que un dispositivo no emparejado mande papel.
/// Si algún día autentica algo serio, esto tiene que cambiar por un CSPRNG.
pub fn token_de_arranque() -> String {
    generar_token()
}

fn generar_token() -> String {
    let n = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let mezcla = n ^ (std::process::id() as u128).wrapping_mul(0x9E37_79B9_7F4A_7C15);
    format!("{:016x}", (mezcla as u64) ^ ((mezcla >> 64) as u64))
}

fn token_de(headers: &HeaderMap) -> &str {
    headers
        .get("x-invventa-token")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
}

/// Autoriza una operación normal (imprimir, ver la cola).
///
/// Vale el token de un dispositivo emparejado **o** el de emparejamiento. Lo
/// segundo es a propósito: la caja recién instalada, antes de emparejar nada,
/// tiene que poder imprimir el ticket de prueba. Si exigiéramos un dispositivo
/// registrado, el primer arranque no podría verificarse.
fn autorizado(estado: &EstadoHub, headers: &HeaderMap) -> bool {
    let t = token_de(headers);
    if t.is_empty() {
        return false;
    }
    t == estado.token || estado.dispositivos.validar(t)
}

/// Autoriza operaciones de ADMINISTRACIÓN: revocar dispositivos, cambiar la
/// impresora. Solo el token de emparejamiento, que vive en la caja.
///
/// La distinción importa: un teléfono emparejado puede imprimir, pero no debe
/// poder echar del local a los demás dispositivos ni reconfigurar el hardware.
fn autorizado_admin(estado: &EstadoHub, headers: &HeaderMap) -> bool {
    let t = token_de(headers);
    !t.is_empty() && t == estado.token
}

/// El cuerpo de `/salud`, en dos tamaños.
///
/// ── POR QUÉ NO SIEMPRE EL COMPLETO ──────────────────────────────────────────
/// Esta ruta **no pide token**, y tiene que seguir sin pedirlo: es la que
/// contesta «¿está viva la caja?», y un teléfono que todavía no se ha
/// emparejado necesita poder preguntarlo. Pero la respuesta llevaba de todo a
/// quien fuera: el resumen de la cola, la IP de la LAN y —lo peor— `web`, que
/// es **la ruta del disco de la caja** donde vive el build.
///
/// Y el hub es alcanzable desde cualquier página que abra un teléfono conectado
/// al wifi del local: basta un `fetch` a `invventa-caja.local:3000/hub/salud`.
/// El CORS no lo impide (ver `rutas`), y tampoco debe: lo que corresponde es no
/// contar de más.
///
/// Así que sin token se contesta lo justo para saber que está viva. Con token
/// —la pantalla del hub, que siempre lo tiene— va todo, y no cambia nada de lo
/// que ya funcionaba.
fn cuerpo_de_salud(estado: &EstadoHub, completo: bool) -> serde_json::Value {
    if !completo {
        return json!({
            "ok": true,
            "servicio": "invventa-hub",
            // La versión se queda: es lo que se le pide al cliente por teléfono
            // cuando algo va mal, y no dice nada que no diga el instalador.
            "version": estado.version,
        });
    }

    serde_json::to_value(RespuestaSalud {
        ok: true,
        servicio: "invventa-hub",
        version: estado.version.clone(),
        puerto: estado.puerto,
        ip_lan: estado.ip_lan.map(|i| i.to_string()),
        cola: estado.cola.resumen(),
        url_nombre: estado.url_nombre.get().cloned(),
        web: estado.web.clone(),
        web_ms: estado.web_ms,
        ancho_papel: estado.cola.ancho(),
        pausa: estado.pausa.activa(),
    })
    // Un fallo de serialización aquí no puede tumbar el sondeo de salud: se
    // degrada al cuerpo mínimo, que es justo lo que esta ruta promete.
    .unwrap_or_else(|_| json!({ "ok": true, "servicio": "invventa-hub" }))
}

async fn salud(State(estado): State<Arc<EstadoHub>>, headers: HeaderMap) -> impl IntoResponse {
    Json(cuerpo_de_salud(&estado, autorizado(&estado, &headers)))
}

async fn imprimir(
    State(estado): State<Arc<EstadoHub>>,
    headers: HeaderMap,
    Json(doc): Json<Documento>,
) -> impl IntoResponse {
    if !autorizado(&estado, &headers) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "ok": false, "error": "token inválido o ausente" })),
        );
    }
    if estado.pausa.activa() {
        return respuesta_de_pausa();
    }

    match estado.cola.encolar(doc) {
        // 202: aceptado, todavía no impreso. Es la verdad, y es importante que
        // el cliente no crea que el papel ya salió.
        Recibo::Encolado => (
            StatusCode::ACCEPTED,
            Json(json!({ "ok": true, "estado": "encolado" })),
        ),
        // Un duplicado NO es un error: el cliente reintentó porque el wifi
        // parpadeó, que es justo lo que debe hacer. Se le dice que ya estaba.
        Recibo::Duplicado => (
            StatusCode::OK,
            Json(json!({ "ok": true, "estado": "duplicado" })),
        ),
        Recibo::Vacio => (
            StatusCode::OK,
            Json(json!({ "ok": true, "estado": "vacio" })),
        ),
    }
}

/// Devuelve el ticket maquetado en texto plano, sin tocar la impresora.
/// Permite revisar alineación y cortes de palabra sin gastar papel — y sin
/// tener impresora, que es la situación mientras se escribe esto.
async fn previsualizar(
    State(estado): State<Arc<EstadoHub>>,
    Json(doc): Json<Documento>,
) -> impl IntoResponse {
    // El ancho VIVO, no la constante: la vista previa tiene que mentir lo menos
    // posible sobre lo que va a salir por el papel. Con la constante, cambiar a
    // 80 mm dejaba la previsualización enseñando 32 columnas para siempre.
    let cols = estado.cola.ancho();
    Json(json!({
        "ok": true,
        "ancho": cols,
        "texto": escpos::previsualizar(&doc, cols),
    }))
}

async fn estado_cola(State(estado): State<Arc<EstadoHub>>) -> impl IntoResponse {
    Json(json!({
        "ok": true,
        "resumen": estado.cola.resumen(),
        "fallidos": estado.cola.fallidos(),
    }))
}

async fn reintentar(
    State(estado): State<Arc<EstadoHub>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    if !autorizado_admin(&estado, &headers) {
        return (StatusCode::UNAUTHORIZED, Json(json!({ "ok": false })));
    }
    let n = estado.cola.reintentar_fallidos();
    (StatusCode::OK, Json(json!({ "ok": true, "reencolados": n })))
}

async fn descartar(
    State(estado): State<Arc<EstadoHub>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    if !autorizado_admin(&estado, &headers) {
        return (StatusCode::UNAUTHORIZED, Json(json!({ "ok": false })));
    }
    let n = estado.cola.descartar_fallidos();
    (StatusCode::OK, Json(json!({ "ok": true, "descartados": n })))
}

/// Lo que hay que enseñar en la pantalla de pairing para que un teléfono se
/// conecte: a dónde apuntar y con qué token. El QR se pinta en el front.
async fn pairing(State(estado): State<Arc<EstadoHub>>) -> impl IntoResponse {
    let url = estado
        .ip_lan
        .map(|ip| format!("http://{}:{}", ip, estado.puerto))
        .unwrap_or_else(|| format!("http://localhost:{}", estado.puerto));

    Json(json!({
        "ok": true,
        "url": url,
        "token": estado.token,
        "impresoras": impresoras_instaladas(),
    }))
}

#[derive(serde::Deserialize)]
struct PeticionEmparejar {
    #[serde(default)]
    nombre: String,
    #[serde(default)]
    rol: String,
}

/// Canjea el token de emparejamiento por uno PROPIO del dispositivo.
///
/// Es lo que hace que revocar sea una operación de un solo elemento. Y es la
/// razón de que el QR pueda quedarse pegado en la pared: quien le saque una
/// foto tendría que además emparejarse, y ese emparejamiento aparece en la
/// lista de la caja con su hora, a la vista del dueño.
async fn emparejar(
    State(estado): State<Arc<EstadoHub>>,
    headers: HeaderMap,
    Json(p): Json<PeticionEmparejar>,
) -> impl IntoResponse {
    if !autorizado_admin(&estado, &headers) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "ok": false, "error": "token de emparejamiento inválido" })),
        );
    }

    let d = estado.dispositivos.emparejar(&p.nombre, &p.rol);
    (
        StatusCode::OK,
        Json(json!({
            "ok": true,
            "id": d.id,
            "nombre": d.nombre,
            "rol": d.rol,
            // Única vez que un token de dispositivo sale del hub: justo al
            // crearlo, hacia su dueño. El listado nunca lo devuelve.
            "token": d.token,
        })),
    )
}

async fn listar_dispositivos(State(estado): State<Arc<EstadoHub>>) -> impl IntoResponse {
    Json(json!({ "ok": true, "dispositivos": estado.dispositivos.listar() }))
}

/// Abre el cajón sin imprimir nada.
///
/// `autorizado()` y no `autorizado_admin()`: abrir el cajón es una operación de
/// cobro, y quien cobra puede ser un teléfono emparejado. Reconfigurar el
/// hardware sigue siendo cosa de la caja; usarlo, no.
async fn abrir_cajon(
    State(estado): State<Arc<EstadoHub>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    if !autorizado(&estado, &headers) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "ok": false, "error": "token inválido o ausente" })),
        );
    }
    if estado.pausa.activa() {
        return respuesta_de_pausa();
    }
    match estado.cola.abrir_cajon() {
        Ok(()) => (StatusCode::OK, Json(json!({ "ok": true }))),
        // 200 con `ok:false` y no un 5xx: que el cajón no abra NO es un fallo
        // del servidor ni algo que el cliente deba reintentar. Es información
        // para el cajero, que tiene una llave.
        Err(e) => (
            StatusCode::OK,
            Json(json!({ "ok": false, "error": e.to_string() })),
        ),
    }
}

#[derive(serde::Deserialize)]
struct PeticionPin {
    #[serde(default)]
    pin: String,
    /// La sesión del teléfono es de un puesto alto: el freno dura 30 s y no
    /// 60. Lo dice el teléfono y no se comprueba: mentir sólo le acorta la
    /// espera a sí mismo, de un minuto a medio.
    #[serde(default)]
    elevado: bool,
}

/// ¿De quién es este PIN? (0.3.9). Sólo para un dispositivo EMPAREJADO: el
/// token de emparejamiento va en el QR de la pared, y con él cualquiera de la
/// red podría preguntar. Contesta la persona o nadie; nunca la lista.
async fn verificar_pin(
    State(estado): State<Arc<EstadoHub>>,
    headers: HeaderMap,
    Json(p): Json<PeticionPin>,
) -> impl IntoResponse {
    let t = token_de(&headers);
    if t.is_empty() || !estado.dispositivos.validar(t) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "ok": false, "error": "token inválido o ausente" })),
        );
    }
    respuesta_de_pin(estado.pines.verificar(t, &p.pin, p.elevado, ahora_ms()))
}

pub fn ahora_ms() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

/// El veredicto en HTTP. 200 con `persona: null` cuando no es de nadie: un
/// PIN equivocado es un caso normal, no un error.
pub fn respuesta_de_pin(
    v: crate::hub::pines::Veredicto,
) -> (StatusCode, Json<serde_json::Value>) {
    use crate::hub::pines::Veredicto;
    match v {
        Veredicto::Es(p) => (StatusCode::OK, Json(json!({ "ok": true, "persona": p }))),
        Veredicto::Nadie => (StatusCode::OK, Json(json!({ "ok": true, "persona": null }))),
        Veredicto::Frenado(s) => (
            StatusCode::TOO_MANY_REQUESTS,
            Json(json!({ "ok": false, "frenado": true, "segundos": s })),
        ),
        Veredicto::SinPlantilla => (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({ "ok": false, "error": "la caja todavía no tiene la plantilla" })),
        ),
    }
}

#[derive(serde::Deserialize)]
struct PeticionAncho {
    #[serde(default)]
    ancho: usize,
}

async fn configurar_ancho(
    State(estado): State<Arc<EstadoHub>>,
    headers: HeaderMap,
    Json(p): Json<PeticionAncho>,
) -> impl IntoResponse {
    if !autorizado_admin(&estado, &headers) {
        return (StatusCode::UNAUTHORIZED, Json(json!({ "ok": false })));
    }
    // Sólo los dos anchos que existen. Un número libre aquí produciría tickets
    // que no caben en ningún rollo, y el fallo se vería en el papel y no antes.
    let cols = match p.ancho {
        n if n == escpos::ANCHO_80 => escpos::ANCHO_80,
        n if n == escpos::ANCHO_58 => escpos::ANCHO_58,
        _ => {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({
                    "ok": false,
                    "error": "ancho no soportado: 32 (58 mm) o 48 (80 mm)"
                })),
            )
        }
    };
    estado.cola.cambiar_ancho(cols);
    (StatusCode::OK, Json(json!({ "ok": true, "ancho": cols })))
}

#[derive(serde::Deserialize)]
struct PeticionRevocar {
    #[serde(default)]
    id: String,
}

/// Cuánto puede llevar un dispositivo sin dar señales antes de que la caja
/// adopte sus ventas.
///
/// Quince minutos y no uno: un mesero que se mete en la cámara de frío pierde
/// la LAN un rato y vuelve. Y equivocarse hacia el drenaje es barato —el
/// drenaje usa `upsert` sobre una clave ya única, así que subir dos veces la
/// misma venta es inofensivo—. Lo caro es no drenar nunca.
pub const VENTANA_VIVO_MS: u128 = 15 * 60 * 1000;

#[derive(Deserialize)]
struct CuerpoRespaldo {
    #[serde(default)]
    anotaciones: Vec<crate::hub::respaldo::Anotacion>,
}

#[derive(Deserialize)]
struct CuerpoConfirmar {
    #[serde(default)]
    claves: Vec<String>,
}

/// Deja una copia de lo que el dispositivo acaba de encolar para Supabase.
///
/// Cualquier dispositivo emparejado puede escribir aquí: dejar una copia de LO
/// SUYO no expone nada de nadie.
async fn respaldar(
    State(estado): State<Arc<EstadoHub>>,
    headers: HeaderMap,
    Json(cuerpo): Json<CuerpoRespaldo>,
) -> impl IntoResponse {
    if !autorizado(&estado, &headers) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "ok": false, "error": "token inválido o ausente" })),
        );
    }

    // El emisor se toma del TOKEN, no del cuerpo. Si viniera en el JSON, un
    // dispositivo podría firmar sus ventas como si fueran de otro y con eso
    // hacer que la caja las adoptara —o que no las adoptara nunca— a voluntad.
    let emisor = token_de(&headers).to_string();

    let mut anotados = 0;
    let mut duplicados = 0;
    let mut invalidos = 0;

    for mut a in cuerpo.anotaciones {
        a.dispositivo = emisor.clone();
        match estado.respaldo.anotar(a) {
            crate::hub::respaldo::Recibo::Anotado => anotados += 1,
            crate::hub::respaldo::Recibo::Duplicado => duplicados += 1,
            crate::hub::respaldo::Recibo::Invalido => invalidos += 1,
        }
    }

    (
        StatusCode::OK,
        Json(json!({
            "ok": true,
            "anotados": anotados,
            "duplicados": duplicados,
            "invalidos": invalidos,
        })),
    )
}

/// «Esto ya subió a Supabase.» Cada dispositivo confirma lo suyo.
async fn confirmar_respaldo(
    State(estado): State<Arc<EstadoHub>>,
    headers: HeaderMap,
    Json(cuerpo): Json<CuerpoConfirmar>,
) -> impl IntoResponse {
    if !autorizado(&estado, &headers) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "ok": false, "error": "token inválido o ausente" })),
        );
    }

    let reconocidas = estado.respaldo.confirmar(&cuerpo.claves);
    (
        StatusCode::OK,
        Json(json!({ "ok": true, "reconocidas": reconocidas })),
    )
}

/// Lo que hay que adoptar: ventas de dispositivos que ya no dan señales.
///
/// **`autorizado_admin` y no `autorizado`, y no es ceremonia:** este endpoint
/// entrega los cobros de todo el local. Con el token normal, cualquier teléfono
/// emparejado se llevaría el historial de ventas de la caja.
async fn respaldo_pendiente(
    State(estado): State<Arc<EstadoHub>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    if !autorizado_admin(&estado, &headers) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "ok": false, "error": "requiere el token de la caja" })),
        );
    }

    // La caja no adopta lo suyo propio —eso lo sube su propia cola, y hacerlo
    // por los dos caminos a la vez sería pedirle a `upsert` que arregle una
    // carrera evitable— pero esa regla ya NO vive aquí: la aplica `pendientes()`
    // mirando la marca `respaldo::CAJA`. Estaba comparando contra el token de
    // quien pregunta, que se regenera en cada arranque, así que después de un
    // reinicio no acertaba nunca. Era la mitad abierta del fallo 5.
    let huerfanas = estado.respaldo.pendientes(|dispositivo| {
        estado
            .dispositivos
            .visto_hace_menos_de(dispositivo, VENTANA_VIVO_MS)
    });

    (
        StatusCode::OK,
        Json(json!({
            "ok": true,
            "resumen": estado.respaldo.resumen(),
            "anotaciones": huerfanas,
        })),
    )
}

/// Lo que hay que decir ANTES de revocar en bloque.
///
/// ── POR QUÉ EL AVISO NO ES CEREMONIA ────────────────────────────────────────
/// Revocar a ciegas es barato de deshacer —se vuelve a escanear el QR— pero a
/// media comida cuesta un servicio: al mesero se le corta el hub sin decirle
/// por qué y deja de imprimir. Así que antes de pulsar hay que saber **a
/// cuántos** afecta y **cuántos llevan ventas sin subir**.
///
/// Y hay una sinergia que conviene entender, porque es la razón de que este
/// botón exista en el cierre de turno: revocar saca al aparato de la ventana de
/// «vivo», así que sus ventas sin confirmar pasan a «Por adoptar» **de
/// inmediato**, sin esperar los 15 minutos. Por eso el orden es
/// **revocar → drenar → cerrar**: si se revoca y no se drena, esas ventas se
/// quedan en el disco de la caja esperando a un aparato que ya no va a volver.
/// No se pierden —el respaldo las tiene— pero nadie va a ir a buscarlas.
///
/// La caja no aparece en ninguna de estas cuentas y tampoco puede caer: su
/// token es el de emparejamiento y no vive en el registro. Ver
/// `Registro::revocar_todos`.
pub fn resumen_de_revocacion(estado: &EstadoHub) -> serde_json::Value {
    let con_trabajo: HashSet<String> = estado.respaldo.tokens_pendientes();
    json!({
        "dispositivos": estado.dispositivos.listar().len(),
        "con_pendientes": estado.dispositivos.cuantos_con_token_en(&con_trabajo),
        "ventas_pendientes": estado.respaldo.ventas_pendientes_ajenas(),
    })
}

/// Revoca TODOS los emparejados. Sólo con el token de la caja.
async fn revocar_todos(
    State(estado): State<Arc<EstadoHub>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    if !autorizado_admin(&estado, &headers) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "ok": false, "error": "requiere el token de la caja" })),
        );
    }
    // El resumen se toma ANTES: después de vaciar el registro ya no se puede
    // decir cuántos tenían trabajo, y ése es justo el dato que hay que devolver
    // para que la pantalla sepa si insistir con «Recuperar ahora».
    let antes = resumen_de_revocacion(&estado);
    let (revocados, sesiones) = estado.dispositivos.revocar_todos_con_sesiones();

    (
        StatusCode::OK,
        Json(json!({ "ok": true, "revocados": revocados, "sesiones": sesiones, "antes": antes })),
    )
}

async fn revocar(
    State(estado): State<Arc<EstadoHub>>,
    headers: HeaderMap,
    Json(p): Json<PeticionRevocar>,
) -> impl IntoResponse {
    if !autorizado_admin(&estado, &headers) {
        return (StatusCode::UNAUTHORIZED, Json(json!({ "ok": false })));
    }
    let quitado = estado.dispositivos.revocar_con_sesion(&p.id);
    (
        StatusCode::OK,
        Json(json!({
            "ok": true,
            "revocado": quitado.is_some(),
            "sesion": quitado.flatten(),
        })),
    )
}

/// 423 (Locked) y no 401: el teléfono sigue emparejado y su token vale; lo
/// que falta es el turno. La app lo distingue para decir por qué no salió el
/// papel en vez de mandar a escanear el QR otra vez.
fn respuesta_de_pausa() -> (StatusCode, Json<serde_json::Value>) {
    (
        StatusCode::LOCKED,
        Json(json!({ "ok": false, "pausa": true, "error": crate::hub::pausa::MENSAJE })),
    )
}

#[derive(serde::Deserialize)]
struct PeticionSesion {
    #[serde(default)]
    sesion: String,
}

/// El teléfono dice con qué sesión de Auth entró (H32, D5). Sólo con su
/// propio token: el del QR no es de ningún teléfono.
async fn fijar_sesion(
    State(estado): State<Arc<EstadoHub>>,
    headers: HeaderMap,
    Json(p): Json<PeticionSesion>,
) -> impl IntoResponse {
    if estado.dispositivos.fijar_sesion(token_de(&headers), &p.sesion) {
        (StatusCode::OK, Json(json!({ "ok": true })))
    } else {
        (StatusCode::UNAUTHORIZED, Json(json!({ "ok": false })))
    }
}

/// ¿Soy un teléfono emparejado? La pantalla del PIN lo pregunta antes de
/// dejar entrar (H32, D5): un teléfono revocado, o que nunca escaneó el QR,
/// sólo entra con la cuenta del dueño.
async fn yo(State(estado): State<Arc<EstadoHub>>, headers: HeaderMap) -> impl IntoResponse {
    match estado.dispositivos.yo(token_de(&headers)) {
        Some(d) => (
            StatusCode::OK,
            Json(json!({ "ok": true, "id": d.id, "nombre": d.nombre })),
        ),
        None => (StatusCode::UNAUTHORIZED, Json(json!({ "ok": false }))),
    }
}

pub fn rutas(estado: Arc<EstadoHub>, dir_web: Option<std::path::PathBuf>) -> Router {
    let api = Router::new()
        .route("/salud", get(salud))
        .route("/pairing", get(pairing))
        .route("/emparejar", post(emparejar))
        .route("/dispositivos", get(listar_dispositivos))
        .route("/dispositivos/revocar", post(revocar))
        .route("/dispositivos/revocar-todos", post(revocar_todos))
        .route("/dispositivos/sesion", post(fijar_sesion))
        .route("/dispositivos/yo", get(yo))
        .route("/imprimir", post(imprimir))
        .route("/previsualizar", post(previsualizar))
        .route("/cola", get(estado_cola))
        .route("/cola/reintentar", post(reintentar))
        .route("/cola/descartar", post(descartar))
        .route("/impresora/ancho", post(configurar_ancho))
        .route("/cajon", post(abrir_cajon))
        .route("/pin", post(verificar_pin))
        .route("/respaldo", post(respaldar))
        .route("/respaldo/confirmar", post(confirmar_respaldo))
        .route("/respaldo/pendientes", get(respaldo_pendiente))
        .with_state(estado);

    let mut app = Router::new().nest("/hub", api).layer(
        // ── SIGUE PERMISIVO, Y ES UNA DECISIÓN ────────────────────────────
        // La ventana de Tauri corre en el origen `tauri://localhost` y hace
        // fetch a `http://127.0.0.1`, que para el navegador es otro origen. En
        // desarrollo hay un tercero, el Vite de `localhost:5173`. Una lista
        // cerrada tendría que acertar los tres en todas las plataformas, y
        // fallar en uno significa que la pantalla del hub deja de responder en
        // la caja — sin error visible.
        //
        // Y no compraría gran cosa: **el CORS no protege este servidor**. Sólo
        // ata a los navegadores; `curl` desde el mismo wifi se lo salta entero.
        // Lo que protege es el token, y para lo que no lleva token —`/salud`—
        // lo correcto no es esconder la puerta sino no contar de más. Eso es lo
        // que hace `cuerpo_de_salud`.
        //
        // Revisar el día que este hub sirva algo que un token no cubra.
        CorsLayer::permissive(),
    );

    if let Some(dir) = dir_web {
        let index = dir.join("index.html");
        // Fallback a index.html: la app usa react-router, así que una recarga
        // en /mesas pide una ruta que no existe como archivo. Sin esto, el
        // mesero que refresca la pantalla se lleva un 404.
        let estaticos = ServeDir::new(&dir).fallback(ServeFile::new(index));
        app = app.fallback_service(estaticos);
    }

    app
}

/// Abre el puerto ANTES de construir el estado del hub, y de forma síncrona.
///
/// El orden importa: la pantalla de pairing enseña la URL con el puerto, y si
/// el 3000 estaba ocupado y el hub acabó en el 3001, el QR tiene que llevar el
/// puerto real. Averiguarlo después de publicar el estado significa enseñar
/// una dirección equivocada durante los primeros segundos — y ésos son justo
/// los que el mesero usa para escanear.
///
/// Se prueban 10 puertos: en una caja con algo más en el 3000 es preferible
/// arrancar en el 3001 y decirlo, que no arrancar.
pub fn abrir_puerto(puerto_preferido: u16) -> std::io::Result<(std::net::TcpListener, u16)> {
    for offset in 0..10u16 {
        let puerto = puerto_preferido.saturating_add(offset);
        // 0.0.0.0 y no 127.0.0.1: escuchando solo en loopback los teléfonos de
        // la LAN no podrían conectarse y el hub no serviría para nada.
        let addr = SocketAddr::from(([0, 0, 0, 0], puerto));
        if let Ok(l) = std::net::TcpListener::bind(addr) {
            l.set_nonblocking(true)?;
            return Ok((l, puerto));
        }
    }
    Err(std::io::Error::new(
        std::io::ErrorKind::AddrInUse,
        format!(
            "no hay puerto libre entre {puerto_preferido} y {}",
            puerto_preferido + 9
        ),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn el_token_no_es_constante_entre_arranques() {
        let a = generar_token();
        std::thread::sleep(std::time::Duration::from_millis(2));
        let b = generar_token();
        assert_ne!(a, b);
        assert_eq!(a.len(), 16);
    }

    fn estado_de_prueba(token: &str) -> EstadoHub {
        let dir = std::env::temp_dir().join(format!(
            "invventa-srv-{}.json",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        EstadoHub {
            cola: crate::hub::cola::Cola::nueva(
                Box::new(crate::hub::transporte::Simulador::nueva(
                    std::env::temp_dir().join("invventa-srv-imp"),
                )),
                escpos::ANCHO_POR_DEFECTO,
                dir.with_extension("cola.json"),
            ),
            respaldo: crate::hub::respaldo::Respaldo::nuevo(
                dir.with_extension("respaldo.ndjson"),
            ),
            token: token.to_string(),
            dispositivos: Registro::nuevo(dir),
            pines: crate::hub::pines::Pines::nuevo(None),
            pausa: crate::hub::pausa::Pausa::nueva(None),
            puerto: 3000,
            ip_lan: None,
            url_nombre: std::sync::OnceLock::new(),
            version: "test".into(),
            web: None,
            web_ms: 0,
        }
    }

    fn con_token(t: &str) -> HeaderMap {
        let mut h = HeaderMap::new();
        h.insert("x-invventa-token", t.parse().unwrap());
        h
    }

    #[test]
    fn salud_sin_token_no_cuenta_donde_vive_el_build() {
        // `web` es la ruta del disco de la caja. Esta ruta no pide token —y no
        // debe pedirlo, es la que contesta si la caja está viva— así que
        // cualquier página que abra un teléfono del local podía preguntarla.
        let e = estado_de_prueba("abc123");
        let publico = cuerpo_de_salud(&e, false);

        assert_eq!(publico["ok"], true);
        assert_eq!(publico["servicio"], "invventa-hub");
        // La versión sí: es lo que se le pide al cliente por teléfono.
        assert!(publico.get("version").is_some());

        for secreto in ["web", "ip_lan", "cola", "puerto", "ancho_papel"] {
            assert!(
                publico.get(secreto).is_none(),
                "«{secreto}» no debería salir sin token"
            );
        }
    }

    #[test]
    fn con_token_sigue_saliendo_todo_lo_que_la_pantalla_necesita() {
        // La contraparte: recortar de más rompería la pantalla del hub, que
        // pide esto cada 5 s y pinta el ancho del papel y el resumen de la cola.
        let e = estado_de_prueba("abc123");
        let completo = cuerpo_de_salud(&e, true);

        let obligatorios = ["ok", "servicio", "version", "puerto", "cola", "ancho_papel"];
        for campo in obligatorios {
            assert!(
                completo.get(campo).is_some(),
                "«{campo}» hace falta en la respuesta con token"
            );
        }
    }

    #[test]
    fn el_token_de_emparejamiento_autoriza_y_el_incorrecto_no() {
        let e = estado_de_prueba("abc123");
        assert!(autorizado(&e, &con_token("abc123")));
        assert!(!autorizado(&e, &con_token("otro")));
        assert!(!autorizado(&e, &HeaderMap::new()));
    }

    #[test]
    fn un_dispositivo_emparejado_puede_imprimir_con_su_propio_token() {
        let e = estado_de_prueba("abc123");
        let d = e.dispositivos.emparejar("Tablet", "mesero");
        assert!(autorizado(&e, &con_token(&d.token)));
    }

    #[test]
    fn pero_no_puede_administrar() {
        // Un teléfono emparejado imprime; no debe poder echar del local a los
        // demás dispositivos ni reconfigurar la impresora.
        let e = estado_de_prueba("abc123");
        let d = e.dispositivos.emparejar("Tablet", "mesero");
        assert!(!autorizado_admin(&e, &con_token(&d.token)));
        assert!(autorizado_admin(&e, &con_token("abc123")));
    }

    #[test]
    fn revocar_deja_al_dispositivo_sin_poder_imprimir() {
        let e = estado_de_prueba("abc123");
        let d = e.dispositivos.emparejar("Teléfono perdido", "mesero");
        assert!(autorizado(&e, &con_token(&d.token)));

        e.dispositivos.revocar(&d.id);
        assert!(!autorizado(&e, &con_token(&d.token)));
    }

    #[tokio::test]
    async fn con_pausa_un_telefono_no_imprime_ni_abre_el_cajon() {
        let e = Arc::new(estado_de_prueba("abc123"));
        let d = e.dispositivos.emparejar("Tel Ana", "mesero");
        e.pausa.poner(true);

        let doc: Documento = serde_json::from_value(json!({
            "id": "pausa-1", "tipo": "comanda", "lineas": []
        }))
        .unwrap();
        let r = imprimir(State(Arc::clone(&e)), con_token(&d.token), Json(doc))
            .await
            .into_response();
        assert_eq!(r.status(), StatusCode::LOCKED);

        let r = abrir_cajon(State(Arc::clone(&e)), con_token(&d.token))
            .await
            .into_response();
        assert_eq!(r.status(), StatusCode::LOCKED);

        // Sin pausa vuelve a imprimir, con el mismo token: no hubo que
        // emparejar otra vez.
        e.pausa.poner(false);
        let doc: Documento = serde_json::from_value(json!({
            "id": "pausa-2", "tipo": "comanda", "lineas": []
        }))
        .unwrap();
        let r = imprimir(State(Arc::clone(&e)), con_token(&d.token), Json(doc))
            .await
            .into_response();
        assert_ne!(r.status(), StatusCode::LOCKED);
        assert!(r.status().is_success());
    }

    #[tokio::test]
    async fn yo_contesta_solo_a_un_telefono_emparejado() {
        let e = Arc::new(estado_de_prueba("abc123"));
        let d = e.dispositivos.emparejar("Tel Ana", "mesero");
        let r = yo(State(Arc::clone(&e)), con_token(&d.token)).await.into_response();
        assert_eq!(r.status(), StatusCode::OK);
        // El token del QR no es de un teléfono.
        let r = yo(State(Arc::clone(&e)), con_token("abc123")).await.into_response();
        assert_eq!(r.status(), StatusCode::UNAUTHORIZED);
        e.dispositivos.revocar(&d.id);
        let r = yo(State(Arc::clone(&e)), con_token(&d.token)).await.into_response();
        assert_eq!(r.status(), StatusCode::UNAUTHORIZED);
    }
}
