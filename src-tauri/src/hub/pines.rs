//! ¿De quién es este PIN? (0.3.9, decisiones S2 y S3 del 05-dic).
//!
//! Hasta la 0.3.8 cada aparato bajaba la plantilla con los PIN en claro y los
//! comparaba él mismo. Desde la 0.3.9 el PIN sale de los teléfonos: el
//! teléfono le manda a la caja lo que tecleó el gerente y la caja contesta
//! quién es, o nadie. En el teléfono no queda PIN ni hash.
//!
//! La caja recibe de su propia ventana (la sesión del dueño, que sí puede leer
//! `pines` y `pin_llaves`) la llave HMAC del local y la tabla hash → persona,
//! y la guarda en su carpeta de datos para contestar aunque arranque sin red.
//!
//! ── POR QUÉ HMAC Y NO BCRYPT ────────────────────────────────────────────────
//! El PIN tiene que ser único por local, y con un hash con sal eso obliga a
//! probarlo contra cada empleado. Con HMAC el mismo PIN da el mismo hash y
//! buscar es un mapa. Lo que se pierde (quien tenga la caja prueba el millón
//! de PIN en un segundo) D17 ya lo dio por perdido: lo que se protege es el
//! teléfono del mesero, y a ése no llega ni la llave ni los hashes.
//!
//! ── EL FRENO ────────────────────────────────────────────────────────────────
//! Sin él, la caja sería la forma rápida de probar PIN desde un teléfono. Tras
//! 5 equivocados seguidos, quien pregunta espera 60 s (30 s si su sesión es de
//! un puesto alto, Chris 05-dic). Un PIN equivocado no dice de quién era, así
//! que el freno va por aparato. Es el mismo freno que `verificar_pin` en la
//! base.
//!
//! Sin nada de Windows ni de Tauri: se prueba con `scripts/pruebas-rust.sh`.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use sha2::Sha256;

/// Fallos seguidos antes de frenar.
pub const FALLOS_ANTES_DEL_FRENO: u32 = 5;
/// Espera tras el freno, en milisegundos.
pub const ESPERA_MS: u128 = 60_000;
pub const ESPERA_ELEVADO_MS: u128 = 30_000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Persona {
    /// `staff` o `usuarios`: los id de las dos tablas se pisan.
    pub tabla: String,
    pub id: i64,
    /// `acceso` u `operativo`.
    pub tipo: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PinGuardado {
    pub hash: String,
    #[serde(flatten)]
    pub persona: Persona,
}

/// Lo que manda la ventana de la caja: la llave en hexadecimal (como la da
/// PostgREST, con o sin el `\x` de bytea) y los hashes de las personas de
/// alta.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Carga {
    pub llave: String,
    pub pines: Vec<PinGuardado>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Veredicto {
    Es(Persona),
    Nadie,
    /// Cuántos segundos faltan para volver a probar.
    Frenado(u64),
    /// La caja todavía no recibe la plantilla (primer arranque sin red).
    SinPlantilla,
}

#[derive(Default)]
struct Freno {
    seguidos: u32,
    ultimo_ms: u128,
}

#[derive(Default)]
struct Interior {
    llave: Vec<u8>,
    por_hash: HashMap<String, Persona>,
    frenos: HashMap<String, Freno>,
}

pub struct Pines {
    interior: Mutex<Interior>,
    archivo: Option<PathBuf>,
}

/// HMAC-SHA256 en hexadecimal: lo mismo que `public.hash_pin` en la base.
pub fn hash_pin(llave: &[u8], pin: &str) -> String {
    let mut mac = Hmac::<Sha256>::new_from_slice(llave).expect("HMAC acepta cualquier largo");
    mac.update(pin.trim().as_bytes());
    mac.finalize()
        .into_bytes()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn de_hex(texto: &str) -> Result<Vec<u8>, String> {
    let t = texto.trim();
    let t = t.strip_prefix("\\x").unwrap_or(t);
    if t.len() % 2 != 0 || t.is_empty() {
        return Err("la llave no es hexadecimal".into());
    }
    (0..t.len())
        .step_by(2)
        .map(|i| {
            u8::from_str_radix(&t[i..i + 2], 16)
                .map_err(|_| "la llave no es hexadecimal".to_string())
        })
        .collect()
}

impl Pines {
    /// Con archivo, lee lo que haya guardado y guarda cada carga nueva.
    pub fn nuevo(archivo: Option<PathBuf>) -> Self {
        let p = Pines {
            interior: Mutex::new(Interior::default()),
            archivo,
        };
        if let Some(a) = &p.archivo {
            if let Ok(texto) = std::fs::read_to_string(a) {
                if let Ok(carga) = serde_json::from_str::<Carga>(&texto) {
                    let _ = p.aplicar(&carga);
                }
            }
        }
        p
    }

    fn aplicar(&self, carga: &Carga) -> Result<usize, String> {
        let llave = de_hex(&carga.llave)?;
        let por_hash: HashMap<String, Persona> = carga
            .pines
            .iter()
            .map(|p| (p.hash.to_lowercase(), p.persona.clone()))
            .collect();
        let n = por_hash.len();
        let mut i = self.interior.lock().unwrap();
        i.llave = llave;
        i.por_hash = por_hash;
        Ok(n)
    }

    /// Reemplaza la plantilla entera. La caja la manda completa cada vez: así
    /// una baja o un PIN quitado no se quedan vivos aquí.
    pub fn cargar(&self, carga: &Carga) -> Result<usize, String> {
        let n = self.aplicar(carga)?;
        if let Some(a) = &self.archivo {
            let texto = serde_json::to_string(carga).map_err(|e| e.to_string())?;
            let tmp = a.with_extension("tmp");
            std::fs::write(&tmp, texto).map_err(|e| e.to_string())?;
            std::fs::rename(&tmp, a).map_err(|e| e.to_string())?;
        }
        Ok(n)
    }

    /// `quien` es el aparato que pregunta (su token, o la caja).
    pub fn verificar(&self, quien: &str, pin: &str, elevado: bool, ahora_ms: u128) -> Veredicto {
        let mut i = self.interior.lock().unwrap();
        if i.llave.is_empty() {
            return Veredicto::SinPlantilla;
        }
        let espera = if elevado {
            ESPERA_ELEVADO_MS
        } else {
            ESPERA_MS
        };
        if let Some(f) = i.frenos.get(quien) {
            if f.seguidos >= FALLOS_ANTES_DEL_FRENO && ahora_ms < f.ultimo_ms + espera {
                let faltan = (f.ultimo_ms + espera - ahora_ms).div_ceil(1000);
                return Veredicto::Frenado(faltan as u64);
            }
        }
        let hash = hash_pin(&i.llave, pin);
        match i.por_hash.get(&hash).cloned() {
            Some(p) => {
                i.frenos.remove(quien);
                Veredicto::Es(p)
            }
            None => {
                let f = i.frenos.entry(quien.to_string()).or_default();
                f.seguidos += 1;
                f.ultimo_ms = ahora_ms;
                Veredicto::Nadie
            }
        }
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    // La llave de 32 bytes en 0x01 y el PIN 123456 dan, en la base,
    // `encode(hmac('123456', decode(repeat('01',32),'hex'), 'sha256'), 'hex')`.
    // Se calculó en Postgres el 05-dic: si esto falla, la caja y la base ya
    // no dicen lo mismo del mismo PIN.
    const LLAVE: &str = "0101010101010101010101010101010101010101010101010101010101010101";
    const HASH_123456: &str = "a25ca770633ffcd93080d6395068543edaaed4603c6b80a24330a8b625d8abc3";

    fn carga() -> Carga {
        Carga {
            llave: format!("\\x{LLAVE}"),
            pines: vec![PinGuardado {
                hash: HASH_123456.into(),
                persona: Persona {
                    tabla: "staff".into(),
                    id: 7,
                    tipo: "acceso".into(),
                },
            }],
        }
    }

    #[test]
    fn el_hash_es_el_mismo_que_en_la_base() {
        assert_eq!(hash_pin(&de_hex(LLAVE).unwrap(), "123456"), HASH_123456);
        assert_eq!(hash_pin(&de_hex(LLAVE).unwrap(), " 123456 "), HASH_123456);
    }

    #[test]
    fn dice_quien_es_y_a_nadie_mas() {
        let p = Pines::nuevo(None);
        assert_eq!(
            p.verificar("tel", "123456", false, 0),
            Veredicto::SinPlantilla
        );
        p.cargar(&carga()).unwrap();
        assert_eq!(
            p.verificar("tel", "123456", false, 0),
            Veredicto::Es(Persona {
                tabla: "staff".into(),
                id: 7,
                tipo: "acceso".into()
            })
        );
        assert_eq!(p.verificar("tel", "654321", false, 0), Veredicto::Nadie);
    }

    #[test]
    fn frena_al_quinto_fallo_y_solo_a_ese_aparato() {
        let p = Pines::nuevo(None);
        p.cargar(&carga()).unwrap();
        for _ in 0..5 {
            assert_eq!(p.verificar("tel", "000000", false, 1_000), Veredicto::Nadie);
        }
        // Ni el PIN bueno pasa mientras dura el freno.
        assert_eq!(
            p.verificar("tel", "123456", false, 2_000),
            Veredicto::Frenado(59)
        );
        // Otro aparato sigue igual.
        assert!(matches!(
            p.verificar("otro", "123456", false, 2_000),
            Veredicto::Es(_)
        ));
        // Pasado el minuto, vuelve a probar.
        assert!(matches!(
            p.verificar("tel", "123456", false, 61_000),
            Veredicto::Es(_)
        ));
        // Y el acierto borra la cuenta.
        assert_eq!(
            p.verificar("tel", "000000", false, 61_500),
            Veredicto::Nadie
        );
    }

    #[test]
    fn un_puesto_alto_espera_treinta_segundos() {
        let p = Pines::nuevo(None);
        p.cargar(&carga()).unwrap();
        for _ in 0..5 {
            p.verificar("tel", "000000", true, 0);
        }
        assert_eq!(
            p.verificar("tel", "123456", true, 1_000),
            Veredicto::Frenado(29)
        );
        assert!(matches!(
            p.verificar("tel", "123456", true, 30_000),
            Veredicto::Es(_)
        ));
    }

    #[test]
    fn una_carga_nueva_reemplaza_y_sobrevive_al_reinicio() {
        let archivo = std::env::temp_dir().join(format!("pines-{}.json", std::process::id()));
        let _ = std::fs::remove_file(&archivo);
        {
            let p = Pines::nuevo(Some(archivo.clone()));
            p.cargar(&carga()).unwrap();
        }
        let p = Pines::nuevo(Some(archivo.clone()));
        assert!(matches!(
            p.verificar("tel", "123456", false, 0),
            Veredicto::Es(_)
        ));
        // La baja: la plantilla nueva ya no lo trae.
        p.cargar(&Carga {
            llave: LLAVE.into(),
            pines: vec![],
        })
        .unwrap();
        assert_eq!(p.verificar("tel", "123456", false, 0), Veredicto::Nadie);
        let _ = std::fs::remove_file(&archivo);
    }

    #[test]
    fn una_llave_que_no_es_hexadecimal_no_se_carga() {
        let p = Pines::nuevo(None);
        assert!(p
            .cargar(&Carga {
                llave: "zz".into(),
                pines: vec![]
            })
            .is_err());
    }
}
