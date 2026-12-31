import { useState, useMemo } from 'react';
import { useAppStore } from '../../store/useAppStore';
import {
  PageShell,
  PageHeader,
  Button,
  Chip,
  EmptyState,
  SearchField,
  SegmentedControl,
  IconButton,
  DataTable,
  Modal,
  ConfirmModal,
} from '../../components/ui';
import { useSyncStore } from '../../store/useSyncStore';
import { localDB } from '../../store/localDB';
import {
  Users,
  Plus,
  Search,
  Edit3,
  Trash2,
  Phone,
  Mail,
  Cake,
  Star,
  Heart,
  MessageSquare,
  ArchiveRestore,
  Ban,
  Save,
  Receipt,
  History,
} from 'lucide-react';
import { formatoDinero } from '../../lib/Dinero';
import { formatoLocal, horaBaseMs, partesDelLocal } from '../../lib/Reloj';

// ¿El cliente cumple años este mes? (cumpleanos = 'YYYY-MM-DD' del input date)
const cumpleEsteMes = (cumpleanos) => {
  if (!cumpleanos || typeof cumpleanos !== 'string') return false;
  const mes = cumpleanos.slice(5, 7);
  const mesActual = String(partesDelLocal().mes).padStart(2, '0');
  return mes === mesActual;
};

export default function CrmScreen() {
  const { clientes, ventas, showToast } = useAppStore();
  const { enqueueAction } = useSyncStore();

  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('Activos');
  const [showModal, setShowModal] = useState(false);
  const [editId, setEditId] = useState(null);
  const [itemAEliminar, setItemAEliminar] = useState(null);
  // Panel de detalle: historial de consumo + stats del cliente.
  const [detalleCliente, setDetalleCliente] = useState(null);

  const [form, setForm] = useState({
    nombre: '',
    telefono: '',
    email: '',
    cumpleanos: '',
    preferencias: '',
    rfc: '',
    razon_social: '',
  });

  // Historial del cliente en detalle: ventas de RAM/Dexie con su cliente_id
  // (la asociación nace en ModalCobro y viaja en nuevaVentaBD).
  const historialDetalle = useMemo(() => {
    if (!detalleCliente) return [];
    return (ventas || [])
      .filter((v) => String(v.cliente_id) === String(detalleCliente.id))
      .sort((a, b) => new Date(b.fecha) - new Date(a.fecha))
      .slice(0, 30);
  }, [ventas, detalleCliente]);

  // El detalle debe reflejar la acumulación EN VIVO (eco realtime de clientes):
  // leemos la versión fresca del store, no el snapshot del click.
  const clienteVivo = useMemo(() => {
    if (!detalleCliente) return null;
    return (
      (clientes || []).find(
        (c) => String(c.id) === String(detalleCliente.id),
      ) || detalleCliente
    );
  }, [clientes, detalleCliente]);

  // ── ESCAPE CIERRA EL CUADRO DE ENCIMA ────────────────────────────────────
  // Estos cuadros se pintan con un `div` suelto y no con los componentes base,
  // así que no heredan el cierre con Escape: se les pone a mano. Cada uno
  // cierra igual que su propio botón de cancelar.
  // El panel de detalle se cierra por `detalleCliente`, que es su estado; se
  // activa por `clienteVivo`, que es lo que de verdad se está pintando.

  // 🌟 FIX: FUNCIÓN DESTRUCTORA DE DUPLICADOS (Asegura unicidad por ID)
  const upsertClienteLocal = (payload) => {
    useAppStore.setState((prev) => {
      // Barremos el arreglo para destruir cualquier clon fantasma que tenga este mismo ID
      const clientesLimpios = (prev.clientes || []).filter(
        (c) => String(c.id) !== String(payload.id),
      );
      // Insertamos la versión actualizada
      return { clientes: [payload, ...clientesLimpios] };
    });
  };

  const listaFiltrada = useMemo(() => {
    return (clientes || [])
      .filter((c) => {
        const matchEstado =
          filtroEstado === 'Activos' ? c.activo !== false : c.activo === false;
        const term = busqueda.toLowerCase();
        const matchBusqueda =
          (c.nombre || '').toLowerCase().includes(term) ||
          (c.telefono || '').toLowerCase().includes(term);
        return matchEstado && matchBusqueda;
      })
      .sort((a, b) => (b.total_gastado || 0) - (a.total_gastado || 0));
  }, [clientes, busqueda, filtroEstado]);

  const abrirNuevo = () => {
    setForm({
      nombre: '',
      telefono: '',
      email: '',
      cumpleanos: '',
      preferencias: '',
      rfc: '',
      razon_social: '',
    });
    setEditId(null);
    setShowModal(true);
  };

  const abrirEditar = (c) => {
    setForm({
      ...c,
      email: c.email || '',
      cumpleanos: c.cumpleanos || '',
      preferencias: c.preferencias || '',
      rfc: c.rfc || '',
      razon_social: c.razon_social || '',
    });
    setEditId(c.id);
    setShowModal(true);
  };

  const guardar = (e) => {
    e.preventDefault();
    if (!form.nombre.trim())
      return showToast('El nombre es obligatorio', 'error');

    // ANTI-CLOBBER de contadores: el form trae visitas/total_gastado/puntos
    // congelados de cuando se abrió el modal — si otra terminal (o la RPC)
    // acumuló mientras tanto, mandarlos PISARÍA los valores frescos. En
    // EDICIÓN el payload remoto NO lleva contadores (el upsert de PostgREST
    // solo escribe las columnas presentes → los contadores del server quedan
    // intactos); en ALTA arrancan en 0.
    const formLimpio = { ...form };
    delete formLimpio.estado; // propiedad basura legada
    delete formLimpio.visitas;
    delete formLimpio.total_gastado;
    delete formLimpio.puntos_lealtad;

    const payload = {
      ...formLimpio,
      id: editId || horaBaseMs(),
      activo: true,
      ...(editId ? {} : { visitas: 0, total_gastado: 0, puntos_lealtad: 0 }),
    };

    enqueueAction('clientes', 'upsert', payload);
    // Local (RAM + Dexie): fusionar con el registro VIVO para conservar los
    // contadores actuales (el eco realtime después trae la verdad del server).
    const vivo = (clientes || []).find(
      (c) => String(c.id) === String(payload.id),
    );
    const fusionado = { ...(vivo || {}), ...payload };
    upsertClienteLocal(fusionado);
    localDB.clientes.put(fusionado).catch(() => {});

    setShowModal(false);
    showToast(editId ? 'Perfil actualizado' : 'Cliente registrado', 'success');
  };

  const toggleEstado = (c) => {
    const { estado, ...clienteLimpio } = c;

    const nuevoEstado = clienteLimpio.activo === false ? true : false;
    const payload = { ...clienteLimpio, activo: nuevoEstado };

    enqueueAction('clientes', 'upsert', payload);
    upsertClienteLocal(payload); // 🌟 Usamos nuestra función local blindada

    showToast(
      `${payload.nombre} ${nuevoEstado ? 'activado' : 'bloqueado'}`,
      'info',
    );
  };

  const eliminarDefinitivo = () => {
    if (!itemAEliminar) return;
    enqueueAction('clientes', 'delete', itemAEliminar);

    useAppStore.setState((prev) => ({
      clientes: (prev.clientes || []).filter(
        (c) => String(c.id) !== String(itemAEliminar.id),
      ),
    }));

    showToast('Cliente borrado de la base de datos', 'success');
    setItemAEliminar(null);
  };

  // ── Cartera en tabla ────────────────────────────────────────────────────
  // El CRM se usa para PREGUNTAR: quién gasta más, quién no vuelve, quién está
  // cerca de canjear. Eso es ordenar y comparar, y en tarjetas no se puede.
  // El detalle rico (historial de consumo, stats en vivo) sigue existiendo:
  // se abre con Enter o con clic, en su panel.
  const columnas = [
    {
      id: 'cliente',
      titulo: 'Cliente',
      celda: (c) => {
        const esVIP = Number(c.total_gastado) > 5000 || Number(c.visitas) > 10;
        return (
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-ui flex items-center justify-center font-bold shrink-0 ${
                c.activo === false
                  ? 'bg-adm-danger/10 text-adm-danger'
                  : esVIP
                    ? 'bg-adm-warn text-adm-warn-fg'
                    : 'bg-adm-chip text-adm-chip-fg'
              }`}
            >
              {(c.nombre && c.nombre[0].toUpperCase()) || '?'}
            </div>
            <div className="min-w-0">
              <p className="font-bold text-adm-ink truncate">
                {c.nombre || 'Sin nombre'}
              </p>
              <p className="text-xs text-adm-muted truncate">
                {c.telefono || c.email || '—'}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      id: 'estado',
      titulo: '',
      ancho: '1%',
      celda: (c) => {
        const esVIP = Number(c.total_gastado) > 5000 || Number(c.visitas) > 10;
        if (c.activo === false) return <Chip tono="peligro">Bloqueado</Chip>;
        return esVIP ? <Chip tono="alerta">VIP</Chip> : null;
      },
    },
    {
      id: 'visitas',
      titulo: 'Visitas',
      alinear: 'der',
      ancho: '1%',
      celda: (c) => (
        <span className="text-adm-muted">{Number(c.visitas) || 0}</span>
      ),
    },
    {
      id: 'gastado',
      titulo: 'Total gastado',
      alinear: 'der',
      ancho: '1%',
      celda: (c) => (
        <span className="font-bold text-adm-ink">
          {formatoDinero(Number(c.total_gastado || 0))}
        </span>
      ),
    },
    {
      id: 'puntos',
      titulo: 'Puntos',
      alinear: 'der',
      ancho: '1%',
      celda: (c) => (
        <span className="text-adm-muted">{Number(c.puntos) || 0}</span>
      ),
    },
    {
      id: 'acciones',
      titulo: '',
      alinear: 'der',
      ancho: '1%',
      celda: (c) => (
        <div className="flex justify-end gap-1">
          <IconButton
            icono={Edit3}
            titulo="Editar"
            onClick={(e) => {
              e.stopPropagation();
              abrirEditar(c);
            }}
          />
          <IconButton
            icono={c.activo === false ? ArchiveRestore : Ban}
            titulo={c.activo === false ? 'Reactivar' : 'Bloquear'}
            onClick={(e) => {
              e.stopPropagation();
              toggleEstado(c);
            }}
          />
          <IconButton
            icono={Trash2}
            titulo="Eliminar definitivamente"
            className="hover:text-adm-danger"
            onClick={(e) => {
              e.stopPropagation();
              setItemAEliminar(c);
            }}
          />
        </div>
      ),
    },
  ];

  return (
    <PageShell>
      <PageHeader
        icono={Heart}
        titulo="CRM y Lealtad"
        descripcion="Base de datos y retención de clientes"
        scopeAtajos="tabla-clientes"
        acciones={
          <Button icono={Plus} onClick={abrirNuevo}>
            Nuevo cliente
          </Button>
        }
      />

      <div className="flex flex-col md:flex-row gap-3 mb-4">
        <SearchField
          icono={Search}
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por nombre o teléfono…"
          className="flex-1 max-w-md"
        />
        <SegmentedControl
          valor={filtroEstado}
          onChange={setFiltroEstado}
          opciones={[
            { id: 'Activos', label: 'Cartera activa' },
            { id: 'Inactivos', label: 'Bloqueados' },
          ]}
        />
      </div>

      <DataTable
        scope="tabla-clientes"
        titulo="Cartera de clientes"
        columnas={columnas}
        filas={listaFiltrada}
        // Enter abre el PANEL de detalle, no el formulario: en CRM lo que se
        // quiere ver primero es el historial, no editar el teléfono.
        onEditar={setDetalleCliente}
        onNuevo={abrirNuevo}
        activo={!showModal && !detalleCliente && !itemAEliminar}
        vacio={
          <EmptyState
            icono={Users}
            titulo="Sin resultados"
            descripcion="No hay clientes que coincidan con la búsqueda."
            accion={
              filtroEstado === 'Activos' ? (
                <Button icono={Plus} onClick={abrirNuevo}>
                  Registrar el primero
                </Button>
              ) : null
            }
          />
        }
      />

      {/* MODAL FORMULARIO */}
      {showModal && (
        <Modal
          titulo={editId ? 'Perfil de Cliente' : 'Nuevo Cliente'}
          subtitulo="Datos y preferencias de servicio"
          icono={Heart}
          ancho="max-w-2xl"
          onClose={() => setShowModal(false)}
          pie={
            <>
              <Button variante="secundario" onClick={() => setShowModal(false)}>
                Cancelar
              </Button>
              <Button type="submit" form="formCrm" icono={Save}>
                {editId ? 'Guardar Cambios' : 'Registrar Cliente'}
              </Button>
            </>
          }
        >
          <form id="formCrm" onSubmit={guardar} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-[10px] font-bold text-adm-muted uppercase tracking-[0.16em] mb-1.5">
                  Nombre Completo *
                </label>
                <input
                  type="text"
                  required
                  value={form.nombre}
                  onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                  placeholder="Ej. Mariana Ríos"
                  className="w-full px-3 py-2.5 bg-adm-bg border border-adm-field rounded-ui font-medium text-adm-ink outline-none transition-all focus:border-adm-accent text-sm"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-adm-muted uppercase tracking-[0.16em] mb-1.5">
                  Teléfono (WhatsApp)
                </label>
                <input
                  type="tel"
                  value={form.telefono}
                  onChange={(e) =>
                    setForm({ ...form, telefono: e.target.value })
                  }
                  placeholder="000 000 0000"
                  className="w-full px-3 py-2.5 bg-adm-bg border border-adm-field rounded-ui font-medium text-adm-ink outline-none transition-all focus:border-adm-accent text-sm"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-adm-muted uppercase tracking-[0.16em] mb-1.5">
                  Cumpleaños
                </label>
                <input
                  type="date"
                  value={form.cumpleanos}
                  onChange={(e) =>
                    setForm({ ...form, cumpleanos: e.target.value })
                  }
                  className="w-full px-3 py-2.5 bg-adm-bg border border-adm-field rounded-ui font-medium text-adm-muted outline-none transition-all focus:border-adm-accent text-sm"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-[10px] font-bold text-adm-muted uppercase tracking-[0.16em] mb-1.5">
                  Correo Electrónico
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="cliente@correo.com"
                  className="w-full px-3 py-2.5 bg-adm-bg border border-adm-field rounded-ui font-medium text-adm-ink outline-none transition-all focus:border-adm-accent text-sm"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-adm-muted uppercase tracking-[0.16em] mb-1.5">
                  RFC (facturación)
                </label>
                <input
                  type="text"
                  value={form.rfc}
                  onChange={(e) =>
                    setForm({ ...form, rfc: e.target.value.toUpperCase() })
                  }
                  placeholder="XAXX010101000"
                  maxLength={13}
                  className="w-full px-3 py-2.5 bg-adm-bg border border-adm-field rounded-ui font-medium text-adm-ink outline-none transition-all uppercase focus:border-adm-accent text-sm"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-adm-muted uppercase tracking-[0.16em] mb-1.5">
                  Razón Social
                </label>
                <input
                  type="text"
                  value={form.razon_social}
                  onChange={(e) =>
                    setForm({ ...form, razon_social: e.target.value })
                  }
                  placeholder="Como aparece en su CSF"
                  className="w-full px-3 py-2.5 bg-adm-bg border border-adm-field rounded-ui font-medium text-adm-ink outline-none transition-all focus:border-adm-accent text-sm"
                />
              </div>

              <div className="md:col-span-2">
                <label className="flex justify-between gap-2 text-[10px] font-bold text-adm-muted uppercase tracking-[0.16em] mb-1.5">
                  <span>Preferencias y Notas</span>
                  <span className="hidden sm:inline text-adm-danger">
                    Alergias, mesa favorita, etc.
                  </span>
                </label>
                <textarea
                  rows="3"
                  value={form.preferencias}
                  onChange={(e) =>
                    setForm({ ...form, preferencias: e.target.value })
                  }
                  placeholder="Ej. Alérgico a los mariscos. Siempre pide hielo extra."
                  className="w-full px-3 py-2.5 bg-adm-bg border border-adm-field rounded-ui font-medium text-adm-ink outline-none transition-all resize-none focus:border-adm-accent text-sm"
                />
              </div>
            </div>
          </form>
        </Modal>
      )}

      {/* PANEL DE DETALLE: stats en vivo + historial de consumo */}
      {clienteVivo && (
        <Modal
          titulo={clienteVivo.nombre}
          subtitulo={
            <span className="flex items-center gap-x-3 gap-y-1 flex-wrap">
              {clienteVivo.telefono && (
                <span className="flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5" /> {clienteVivo.telefono}
                </span>
              )}
              {clienteVivo.email && (
                <span className="flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5" /> {clienteVivo.email}
                </span>
              )}
              {cumpleEsteMes(clienteVivo.cumpleanos) && (
                <span className="flex items-center gap-1 text-adm-danger">
                  <Cake className="w-3.5 h-3.5" /> ¡Cumple este mes!
                </span>
              )}
            </span>
          }
          inicial={(clienteVivo.nombre || '?')[0].toUpperCase()}
          ancho="max-w-2xl"
          onClose={() => setDetalleCliente(null)}
          cerrarAlTocarFuera
          pie={
            <>
              <Button
                variante="secundario"
                onClick={() => setDetalleCliente(null)}
              >
                Cerrar
              </Button>
              <Button
                icono={Edit3}
                onClick={() => {
                  const c = clienteVivo;
                  setDetalleCliente(null);
                  abrirEditar(c);
                }}
              >
                Editar perfil
              </Button>
            </>
          }
        >
          {/* Stats reales (alimentadas por la RPC, eco realtime en vivo) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="bg-adm-bg p-4 rounded-ui border border-adm-border text-center">
              <p className="text-[9px] font-black text-adm-muted uppercase tracking-wider mb-1">
                Visitas
              </p>
              <p className="text-xl font-black tabular-nums text-adm-ink">
                {Number(clienteVivo.visitas) || 0}
              </p>
            </div>
            <div className="bg-adm-bg p-4 rounded-ui border border-adm-border text-center col-span-2 sm:col-span-1 order-last sm:order-none">
              <p className="text-[9px] font-black text-adm-muted uppercase tracking-wider mb-1">
                Total Gastado
              </p>
              <p className="text-xl font-black tabular-nums text-adm-ink">
                {formatoDinero(Number(clienteVivo.total_gastado || 0))}
              </p>
            </div>
            <div className="bg-adm-warn/10 p-4 rounded-ui border border-adm-warn/30 text-center">
              <p className="text-[9px] font-black text-adm-warn uppercase tracking-wider mb-1 flex items-center justify-center gap-1">
                <Star className="w-3 h-3" /> Puntos
              </p>
              <p className="text-xl font-black tabular-nums text-adm-warn">
                {Number(clienteVivo.puntos_lealtad) || 0}
              </p>
            </div>
          </div>

          {(clienteVivo.rfc || clienteVivo.razon_social) && (
            <div className="bg-adm-bg p-4 rounded-ui border border-adm-border">
              <p className="text-[9px] font-black text-adm-muted uppercase tracking-wider mb-1 flex items-center gap-1.5">
                <Receipt className="w-3.5 h-3.5" /> Datos de facturación
              </p>
              <p className="font-black text-adm-ink text-sm">
                {clienteVivo.razon_social || '—'}
              </p>
              <p className="font-bold text-adm-muted text-xs uppercase">
                {clienteVivo.rfc || 'Sin RFC'}
              </p>
            </div>
          )}

          {clienteVivo.preferencias && (
            <div className="flex items-start gap-3 text-xs font-bold text-adm-danger bg-adm-danger/10 border border-adm-danger/30 px-4 py-3 rounded-ui">
              <MessageSquare className="w-4 h-4 text-adm-danger shrink-0 mt-0.5" />
              <span>{clienteVivo.preferencias}</span>
            </div>
          )}

          {/* Historial de consumo (ventas locales con cliente_id) */}
          <div>
            <p className="text-xs font-black text-adm-muted uppercase tracking-widest mb-3 flex items-center gap-2">
              <History className="w-4 h-4" /> Historial de consumo
            </p>
            {historialDetalle.length === 0 ? (
              <p className="text-sm font-bold text-adm-muted bg-adm-bg rounded-ui border border-dashed border-adm-border p-6 text-center">
                Sin ventas asociadas en este dispositivo todavía. Asocia al
                cliente desde el cobro en el POS.
              </p>
            ) : (
              <div className="space-y-2">
                {historialDetalle.map((v) => (
                  <div
                    key={v.id}
                    className="flex justify-between items-center bg-adm-bg rounded-ui border border-adm-border px-4 py-3"
                  >
                    <div>
                      <p className="font-black text-adm-ink text-sm">
                        {v.folio}
                      </p>
                      <p className="text-[10px] font-bold text-adm-muted">
                        {v.fecha
                          ? formatoLocal(new Date(v.fecha), {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            })
                          : ''}
                        {v.metodo_pago ? ` · ${v.metodo_pago}` : ''}
                      </p>
                    </div>
                    <p className="font-black text-adm-ink">
                      {formatoDinero(Number(v.total || 0))}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* MODAL ELIMINAR */}
      {itemAEliminar && (
        <ConfirmModal
          icono={Trash2}
          titulo="¿Eliminar Cliente?"
          mensaje="Se perderán sus puntos y su historial de vida. Se recomienda solo Bloquearlo."
          textoConfirmar="Eliminar"
          onCancelar={() => setItemAEliminar(null)}
          onConfirmar={eliminarDefinitivo}
        />
      )}
    </PageShell>
  );
}
