import { useEffect } from 'react';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Outlet,
  useLocation,
} from 'react-router-dom';
import { useAppStore } from './store/useAppStore';
import { useAuthStore } from './features/auth/useAuthStore';
import { useSessionStore } from './store/useSessionStore';
import { useConexion } from './hooks/useConexion';
import { usePlantillaDePines } from './hooks/usePlantillaDePines';
import { useTelefonosFuera } from './hooks/useTelefonosFuera';
import { useRelojDeLaBase } from './hooks/useRelojDeLaBase';
import { useCierreAutomatico } from './hooks/useCierreAutomatico';
import { useTraerPosOrden } from './store/posOrden';
import AvisoReloj from './components/AvisoReloj';
import { FranjaConexionSuelta } from './components/FranjaConexion';
import { FranjaCierreSuelta } from './features/dashboard/FranjaCierre';
import { usePermisos } from './hooks/usePermisos';
import { derivarPlan } from './hooks/usePlan';
import { capturarTokenDeUrl, avisarAppLista, enTauri } from './lib/Hub';

import SidebarLayout from './components/SidebarLayout';

import LoginScreen from './features/auth/LoginScreen';
import RecuperarScreen from './features/auth/RecuperarScreen';
import NuevaContrasenaScreen from './features/auth/NuevaContrasenaScreen';
import RelojChecadorScreen from './features/rh/RelojChecadorScreen';
import EsperaScreen from './features/operacion/EsperaScreen';

import PaywallScreen from './features/suscripciones/PaywallScreen';
import BillingScreen from './features/suscripciones/BillingScreen';

import PerfilScreen from './features/auth/PerfilScreen';
import DashboardScreen from './features/dashboard/DashboardScreen';
import MesasScreen from './features/operacion/MesasScreen';
import PosScreen from './features/pos/PosScreen';
import KdsScreen from './features/kds/KdsScreen';
import PropineroScreen from './features/operacion/PropineroScreen';
import RecetasScreen from './features/catalogos/RecetasScreen';
import ModificadoresScreen from './features/catalogos/ModificadoresScreen';
import IngredientesScreen from './features/catalogos/IngredientesScreen';
import ComprasScreen from './features/compras/ComprasScreen';
import RecepcionScreen from './features/compras/RecepcionScreen';
import MermasScreen from './features/inventario/MermasScreen';
import ProveedoresScreen from './features/inventario/ProveedoresScreen';
import GastosScreen from './features/gastos/GastosScreen';
import EmpleadosScreen from './features/rh/EmpleadosScreen';
import NominasScreen from './features/rh/NominasScreen';
import PermisosScreen from './features/rh/PermisosScreen';
import ClientesScreen from './features/crm/ClientesScreen';
import ReportesScreen from './features/analisis/ReportesScreen';
import FacturasScreen from './features/analisis/FacturasScreen';
import ConfiguracionScreen from './features/ajustes/ConfiguracionScreen';
import AuditoriaScreen from './features/ajustes/AuditoriaScreen';
import ZonasImpresionScreen from './features/ajustes/ZonasImpresionScreen';
import HubScreen from './features/ajustes/HubScreen';
import LoginEmpleadoScreen from './features/auth/LoginEmpleadosScreen';

import EscritorioTest from './views/EscritorioTest';

// ─── GUARDS DE NAVEGACIÓN ──────────────────────────────────────────────────

function AdminRoute() {
  const user = useAuthStore((s) => s.user);
  const authLoading = useAuthStore((s) => s.isLoading);
  if (authLoading) return null;
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}

function SuscripcionRoute() {
  const suscripcion = useAuthStore((s) => s.suscripcion);
  const authLoading = useAuthStore((s) => s.isLoading);
  if (authLoading) return null;

  // Fase 1: la vigencia vive en UN solo lugar (derivarPlan): trial→trial_hasta,
  // activo/moroso→fecha_vencimiento+dias_gracia, suspendido/cancelado→paywall.
  const { vigente } = derivarPlan(suscripcion);
  if (!vigente) return <Navigate to="/paywall" replace />;
  return <Outlet />;
}

// Gate de módulo premium (lealtad, multisucursal, cfdi): si el plan/addons no
// lo incluyen, manda al paywall CONTEXTUAL (sabe qué módulo se intentó abrir).
function ModuloRoute({ modulo }) {
  const suscripcion = useAuthStore((s) => s.suscripcion);
  const { tieneModulo } = derivarPlan(suscripcion);
  if (!tieneModulo(modulo))
    return <Navigate to={`/paywall?modulo=${modulo}`} replace />;
  return <Outlet />;
}

function EmpleadoRoute() {
  const { getRutaInicial, cajaBloqueada } = useSessionStore();
  const { persona, porPin, puedeVerRuta, flag } = usePermisos();
  const location = useLocation();

  // Sin un PIN vigente opera el aparato. Si es de gestión, pasa: es el dueño o
  // el gerente en su propia sesión. Si no, se vuelve al PIN. No hace falta
  // limpiar el estado viejo aquí: `/checador` está fuera del layout —no hay
  // Topbar que enseñe un nombre rancio— y el siguiente PIN lo pisa entero.
  // Limpiarlo desde el render sería un `setState` en cascada.
  // Con el candado de la caja puesto (alguien puso su PIN y ya salió), la
  // gestión del aparato no basta: hay que pedirla en el checador.
  if (!porPin) {
    if (persona && flag('gestion') && !cajaBloqueada) return <Outlet />;
    return <Navigate to="/checador" replace />;
  }

  // Con un PIN vigente manda el rol de quien lo puso, aunque el aparato sea
  // del dueño (la caja): antes, la gestión del aparato lo dejaba pasar a todo.
  // Sin permiso, se le manda a SU ruta principal, no al perfil general.
  if (!puedeVerRuta(location.pathname)) {
    return <Navigate to={getRutaInicial()} replace />;
  }

  return <Outlet />;
}

function TurnoRoute() {
  const { hayTurnoActivo, faltaMarca } = useSessionStore();
  const { flag, porPin } = usePermisos();
  // Suscribirse a las marcas: la que se acaba de escribir en el reloj tiene que
  // abrir la puerta sin recargar.
  useAppStore((s) => s.asistencias);
  const cargadas = useAppStore((s) => s.asistenciasCargadas);

  // La pared (H54) va antes del atajo de `exento_turno`: el gerente no
  // necesita caja abierta para operar, pero sí haber marcado su entrada.
  if (porPin && cargadas && faltaMarca()) {
    return <Navigate to="/checador?falta=entrada" replace />;
  }

  // Exento o no, lo dice quien opera (ver `quienOpera`): el cajero que puso
  // su PIN en la caja espera la apertura como en su teléfono, aunque el dueño
  // del aparato sea exento.
  if (flag('exento_turno')) return <Outlet />;
  return hayTurnoActivo() ? <Outlet /> : <Navigate to="/espera" replace />;
}

// Enrutador inteligente para la ruta raíz "/"
function RootRedirect() {
  const { getRutaInicial } = useSessionStore();
  const { porPin, cap, flag } = usePermisos();
  const cajaBloqueada = useSessionStore((st) => st.cajaBloqueada);

  if (!porPin && flag('gestion') && !cajaBloqueada) {
    return <Navigate to={cap.ruta_inicial || '/dashboard'} replace />;
  }
  return <Navigate to={getRutaInicial()} replace />;
}

// ─── APLICACIÓN PRINCIPAL ──────────────────────────────────────────────────

export default function App() {
  // La señal de internet, y ponerse al día al volver (0.3.20).
  useConexion();
  // La caja le pasa al hub la plantilla de PIN (0.3.9). En un teléfono, nada.
  usePlantillaDePines();
  useTelefonosFuera();
  // La hora de la base y la zona del local (H52).
  useRelojDeLaBase();
  // La caja cierra sola el turno que se quedó abierto (0.3.19).
  useCierreAutomatico();
  // El orden de La Caja: lo más vendido (0.3.21).
  useTraerPosOrden();

  const checkSession = useAuthStore((s) => s.checkSession);
  const authLoading = useAuthStore((s) => s.isLoading);
  const dataLoading = useAppStore((s) => s.isLoading);

  useEffect(() => {
    const isDark =
      localStorage.getItem('theme') === 'dark' ||
      (!('theme' in localStorage) &&
        window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', isDark);
    // (Proyecto D) adelantar el tema de color del tenant sin esperar el fetch
    const temaC = localStorage.getItem('tema_color');
    if (temaC && temaC !== 'terracota') {
      document.documentElement.dataset.tema = temaC;
    }
  }, []);

  useEffect(() => {
    if (checkSession) checkSession();
  }, [checkSession]);

  // Emparejamiento con el hub (fase 3.3). El QR de la caja es una URL normal
  // con `?token=` dentro, así que un solo escaneo trae al dispositivo Y lo
  // empareja. Se hace ANTES de cualquier impresión y se borra el token de la
  // barra de direcciones, para que no acabe en el historial ni en una captura.
  useEffect(() => {
    // No se espera: emparejar es un extra sobre la app, no un requisito para
    // usarla. Si el hub no responde, el mesero sigue tomando comandas y lo
    // único que falta es el papel.
    void capturarTokenDeUrl();
  }, []);

  // ── Cerrar el splash de la caja ────────────────────────────────────────
  // Se avisa cuando la app está USABLE —sesión resuelta y datos hidratados—,
  // no a los N segundos. La ventana principal arranca oculta, así que este
  // aviso es lo único que la muestra. Rust tiene además un interruptor de
  // seguridad a los 12 s por si esto no llegara nunca.
  const listaParaUsar = !authLoading && !dataLoading;
  useEffect(() => {
    if (!listaParaUsar || !enTauri()) return;
    void avisarAppLista();
  }, [listaParaUsar]);

  return (
    <div className="bg-adm-bg text-adm-ink min-h-screen transition-colors duration-lenta font-sans">
      {(authLoading || dataLoading) && (
        <div className="fixed inset-0 z-[999] bg-adm-bg flex flex-col items-center justify-center transition-colors duration-lenta">
          <div className="w-12 h-12 border-4 border-adm-accent border-t-transparent rounded-full animate-spin mb-4" />
          <h2 className="text-xl font-bold font-syne tracking-widest uppercase text-adm-ink">
            Cargando Contenido...
          </h2>
        </div>
      )}

      <AvisoReloj />

      <BrowserRouter>
        <FranjaConexionSuelta />
        <FranjaCierreSuelta />
        <Routes>
          {/* ─── RUTAS PÚBLICAS (sin sesión) ─── */}
          {/* El login del empleado DEBE ser público: el empleado llega a su */}
          {/* dispositivo sin sesión. Si estuviera tras AdminRoute, sin user */}
          {/* lo rebotaría a /login (el del admin) y nunca renderizaría. */}
          <Route path="/login" element={<LoginScreen />} />
          {/* Registro cerrado mientras dura la prueba con los fundadores
              (19-nov). Quien llegue con un enlace viejo cae en el login en vez
              de en un formulario que el servidor va a rechazar. La pantalla se
              queda en features/auth/RegistroScreen.jsx para reabrirlo. */}
          <Route path="/registro" element={<Navigate to="/login" replace />} />
          {/* Recuperación de contraseña: PÚBLICAS y fuera de todo guard. Quien
              llega aquí no tiene sesión —es justo el problema— y /nueva-contrasena
              abre una sesión temporal desde el enlace del correo, así que un
              guard la mandaría al login y cortaría el único camino de vuelta. */}
          <Route path="/recuperar" element={<RecuperarScreen />} />
          <Route path="/nueva-contrasena" element={<NuevaContrasenaScreen />} />
          <Route path="/loginempleados" element={<LoginEmpleadoScreen />} />
          <Route path="/checador" element={<RelojChecadorScreen />} />
          <Route path="/espera" element={<EsperaScreen />} />

          <Route element={<AdminRoute />}>
            <Route path="/paywall" element={<PaywallScreen />} />

            <Route element={<SuscripcionRoute />}>
              <Route element={<SidebarLayout />}>
                <Route element={<EmpleadoRoute />}>
                  <Route path="/perfil" element={<PerfilScreen />} />
                  <Route
                    path="/asistencias"
                    element={<RelojChecadorScreen />}
                  />

                  <Route element={<TurnoRoute />}>
                    <Route path="/mesas" element={<MesasScreen />} />
                    <Route path="/pos" element={<PosScreen />} />
                    <Route path="/propinas" element={<PropineroScreen />} />
                    <Route path="/kds" element={<KdsScreen />} />
                  </Route>

                  <Route path="/dashboard" element={<DashboardScreen />} />
                  <Route path="/recetas" element={<RecetasScreen />} />
                  <Route
                    path="/modificadores"
                    element={<ModificadoresScreen />}
                  />
                  <Route
                    path="/ingredientes"
                    element={<IngredientesScreen />}
                  />
                  <Route path="/compras" element={<ComprasScreen />} />
                  <Route path="/recepcion" element={<RecepcionScreen />} />
                  <Route path="/mermas" element={<MermasScreen />} />
                  <Route path="/proveedores" element={<ProveedoresScreen />} />
                  <Route path="/gastos" element={<GastosScreen />} />
                  <Route path="/empleados" element={<EmpleadosScreen />} />
                  <Route path="/nominas" element={<NominasScreen />} />
                  <Route path="/permisos" element={<PermisosScreen />} />
                  <Route element={<ModuloRoute modulo="lealtad" />}>
                    <Route path="/clientes" element={<ClientesScreen />} />
                  </Route>
                  <Route path="/reportes" element={<ReportesScreen />} />
                  <Route element={<ModuloRoute modulo="cfdi" />}>
                    <Route path="/facturas" element={<FacturasScreen />} />
                  </Route>
                  <Route path="/mi-plan" element={<BillingScreen />} />
                  <Route
                    path="/zonas-produccion"
                    element={<ZonasImpresionScreen />}
                  />
                  <Route path="/hub" element={<HubScreen />} />
                  <Route path="/auditoria" element={<AuditoriaScreen />} />
                  <Route
                    path="/configuracion"
                    element={<ConfiguracionScreen />}
                  />
                </Route>

                <Route path="/" element={<RootRedirect />} />
                <Route
                  path="/inventario"
                  element={<Navigate to="/ingredientes" replace />}
                />
                <Route path="*" element={<RootRedirect />} />
              </Route>
            </Route>
          </Route>
          <Route path="/escritorio-test" element={<EscritorioTest />} />
        </Routes>
      </BrowserRouter>
    </div>
  );
}
