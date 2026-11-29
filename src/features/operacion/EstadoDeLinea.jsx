// src/features/operacion/EstadoDeLinea.jsx
// ─────────────────────────────────────────────────────────────────────────────
// QUÉ PASÓ CON LO ENVIADO DE UNA LÍNEA (0.3.7)
//
// Hasta la 0.3.6 la línea decía «Enviado: 2» y nada más, y el inspector de
// mesas y el traspaso decían «en cocina» con cualquier unidad enviada, aunque
// ya estuviera servida. Ahora las tres pantallas leen lo mismo (Chris, 29-nov:
// que no se contradigan nunca): entregado, listo y en cocina, que suman lo
// enviado. La aritmética está en `lib/Entregas.js`.
//
// Un chip por estado, y no uno solo con «·», porque en el teléfono el renglón
// es angosto: tres chips se acomodan en dos renglones y cada uno se sigue
// leyendo entero. `whitespace-nowrap` no es estética: partido, «En cocina:» en
// un renglón y el número en otro, un mesero con prisa no lo lee. Y ese número
// es el que explica por qué el POS no deja quitar esas unidades sin un
// gerente.
// ─────────────────────────────────────────────────────────────────────────────

const TONOS = {
  entregado: 'text-ops-ok bg-ops-ok/10 border-ops-ok/30',
  listo: 'text-ops-accent bg-ops-accent/10 border-ops-accent/30',
  enCocina: 'text-ops-warn bg-ops-warn/10 border-ops-warn/30',
};

const ETIQUETAS = {
  entregado: 'Entregado',
  listo: 'Listo',
  enCocina: 'En cocina',
};

/**
 * @param {{entregado:number, listo:number, enCocina:number}} estado
 *   El de la línea, de `estadoDeLineas`. Sin estado o todo en cero, nada.
 */
export default function EstadoDeLinea({ estado, className = '' }) {
  if (!estado) return null;
  const partes = ['entregado', 'listo', 'enCocina'].filter(
    (k) => (estado[k] || 0) > 0,
  );
  if (partes.length === 0) return null;
  return (
    <div
      data-testid="estado-de-linea"
      className={`flex flex-wrap gap-1.5 ${className}`}
    >
      {partes.map((k) => (
        <span
          key={k}
          className={`text-[10px] font-black uppercase tracking-widest whitespace-nowrap px-2 py-1 rounded-ui border ${TONOS[k]}`}
        >
          {ETIQUETAS[k]}: {estado[k]}
        </span>
      ))}
    </div>
  );
}
