import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export interface Departamento { id: number; codigo: string; nombre: string; color: string }
export const useDepartamentos = () => useQuery({ queryKey: ['departamentos'], queryFn: () => api.get<Departamento[]>('/maestros/departamentos'), staleTime: 300_000 });
export const useUsuariosBasico = () => useQuery({ queryKey: ['usuarios-basico'], queryFn: () => api.get<any[]>('/usuarios/basico'), staleTime: 120_000 });
export const useTiposTramite = () => useQuery({ queryKey: ['tipos-tramite'], queryFn: () => api.get<any[]>('/maestros/tipos-tramite?activos=true'), staleTime: 120_000 });
export const useConceptos = () => useQuery({ queryKey: ['conceptos'], queryFn: () => api.get<any[]>('/maestros/conceptos?activos=true'), staleTime: 120_000 });
export function useDepartamento(codigo?: string) {
  const { data } = useDepartamentos();
  return data?.find((d) => d.codigo === codigo);
}
