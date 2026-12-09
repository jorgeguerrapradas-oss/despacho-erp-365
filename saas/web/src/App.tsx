import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from './lib/api';
import { AuthProvider, useAuth } from './lib/auth';
import { useEnLinea } from './lib/pwa';
import { Cargando, ProveedorUI, Vacio } from './components/ui';
import { Layout } from './components/Layout';
import Login from './pages/Login';
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Clientes = lazy(() => import('./pages/Clientes'));
const ClienteFicha = lazy(() => import('./pages/ClienteFicha'));
const Expedientes = lazy(() => import('./pages/Expedientes'));
const ExpedienteFicha = lazy(() => import('./pages/ExpedienteFicha'));
const Laboral = lazy(() => import('./pages/Laboral'));
const Fiscal = lazy(() => import('./pages/Fiscal'));
const Administrativo = lazy(() => import('./pages/Administrativo'));
const Trafico = lazy(() => import('./pages/Trafico'));
const VehiculoFicha = lazy(() => import('./pages/Trafico').then((m) => ({ default: m.VehiculoFicha })));
const Documentos = lazy(() => import('./pages/Documentos'));
const Calendario = lazy(() => import('./pages/Calendario'));
const Tareas = lazy(() => import('./pages/Tareas'));
const Facturacion = lazy(() => import('./pages/Facturacion'));
const FacturaFicha = lazy(() => import('./pages/FacturaFicha'));
const PresupuestoFicha = lazy(() => import('./pages/FacturaFicha').then((m) => ({ default: m.PresupuestoFicha })));
const Comunicaciones = lazy(() => import('./pages/Comunicaciones'));
const Informes = lazy(() => import('./pages/Informes'));
const Empleados = lazy(() => import('./pages/Empleados'));
const Administracion = lazy(() => import('./pages/Administracion'));
const Perfil = lazy(() => import('./pages/Perfil'));

const qc = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      retry: (n, e) => !(e instanceof ApiError && [401, 403, 404].includes(e.status)) && n < 2,
    },
  },
});

function Rutas() {
  const { usuario, cargando, puede } = useAuth();
  if (cargando) return <Cargando texto="Iniciando sesión…" />;
  if (!usuario) return <Login />;
  return (
    <Suspense fallback={<Cargando />}>
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="clientes" element={<Clientes />} />
        <Route path="clientes/:id" element={<ClienteFicha />} />
        <Route path="expedientes" element={<Expedientes />} />
        <Route path="expedientes/:id" element={<ExpedienteFicha />} />
        <Route path="laboral" element={<Laboral />} />
        <Route path="fiscal" element={<Fiscal />} />
        <Route path="administrativo" element={<Administrativo />} />
        <Route path="trafico" element={<Trafico />} />
        <Route path="trafico/vehiculos/:id" element={<VehiculoFicha />} />
        <Route path="documentos" element={<Documentos />} />
        <Route path="calendario" element={<Calendario />} />
        <Route path="tareas" element={<Tareas />} />
        <Route path="comunicaciones" element={<Comunicaciones />} />
        {puede('ver_facturacion') && <>
          <Route path="facturacion" element={<Facturacion />} />
          <Route path="facturacion/facturas/:id" element={<FacturaFicha />} />
          <Route path="facturacion/presupuestos/:id" element={<PresupuestoFicha />} />
        </>}
        {puede('informes') && <Route path="informes" element={<Informes />} />}
        <Route path="empleados" element={<Empleados />} />
        {(puede('configurar') || puede('ver_auditoria')) && <Route path="administracion" element={<Administracion />} />}
        <Route path="perfil" element={<Perfil />} />
        <Route path="login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Vacio texto="La página solicitada no existe o no tiene permiso para verla." />} />
      </Route>
    </Routes>
    </Suspense>
  );
}

function AvisoSinConexion() {
  const enLinea = useEnLinea();
  if (enLinea) return null;
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-[100] bg-amber-500 px-4 py-2 text-center text-sm font-medium text-white">
      Sin conexión a Internet. Los datos no se guardan en este dispositivo; vuelva a intentarlo cuando recupere la conexión.
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <ProveedorUI>
        <AvisoSinConexion />
        <BrowserRouter>
          <AuthProvider>
            <Rutas />
          </AuthProvider>
        </BrowserRouter>
      </ProveedorUI>
    </QueryClientProvider>
  );
}
