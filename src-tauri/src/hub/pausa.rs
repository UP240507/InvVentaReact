//! La pausa de la impresión sin turno abierto (H32, 0.3.10).
//!
//! Decidido por Chris el 28-nov: al cerrar el turno los teléfonos dejan de
//! imprimir hasta el siguiente. **No se revocan**: al día siguiente basta el
//! PIN, sin volver a escanear el QR. Por eso es una marca aparte y no un
//! `revocar_todos`.
//!
//! El hub no sabe nada del turno: quien la pone y la quita es la caja (su app
//! vigila el turno). Lo que sí hace el hub es recordarla: se guarda en disco
//! para que reiniciar la caja de noche no deje imprimir a los teléfonos.
//!
//! Sólo frena lo que llega por HTTP, que son los teléfonos. La caja imprime
//! por comandos de Tauri y no pasa por aquí: el corte Z sale después de
//! cerrar el turno, con la pausa ya puesta.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};

use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Default)]
struct Archivo {
    #[serde(default)]
    pausada: bool,
}

pub struct Pausa {
    activa: AtomicBool,
    archivo: Option<PathBuf>,
}

/// Lo que ve un teléfono que intenta imprimir con la pausa puesta.
pub const MENSAJE: &str = "Impresión en pausa: no hay turno abierto";

impl Pausa {
    pub fn nueva(archivo: Option<PathBuf>) -> Self {
        let pausada = archivo
            .as_ref()
            .and_then(|a| std::fs::read(a).ok())
            .and_then(|b| serde_json::from_slice::<Archivo>(&b).ok())
            .map(|a| a.pausada)
            .unwrap_or(false);
        Self {
            activa: AtomicBool::new(pausada),
            archivo,
        }
    }

    pub fn activa(&self) -> bool {
        self.activa.load(Ordering::SeqCst)
    }

    pub fn poner(&self, pausada: bool) {
        self.activa.store(pausada, Ordering::SeqCst);
        if let Some(a) = &self.archivo {
            if let Some(padre) = a.parent() {
                let _ = std::fs::create_dir_all(padre);
            }
            if let Ok(json) = serde_json::to_vec(&Archivo { pausada }) {
                let _ = std::fs::write(a, json);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(nombre: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "invventa-pausa-{nombre}-{}.json",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ))
    }

    #[test]
    fn sin_archivo_arranca_sin_pausa() {
        // Una caja recién instalada, o una que viene de la 0.3.9: imprime.
        assert!(!Pausa::nueva(Some(temp("nada"))).activa());
        assert!(!Pausa::nueva(None).activa());
    }

    #[test]
    fn la_pausa_sobrevive_a_un_reinicio() {
        let f = temp("reinicio");
        Pausa::nueva(Some(f.clone())).poner(true);
        assert!(Pausa::nueva(Some(f.clone())).activa());
        Pausa::nueva(Some(f.clone())).poner(false);
        assert!(!Pausa::nueva(Some(f.clone())).activa());
        let _ = std::fs::remove_file(&f);
    }
}
