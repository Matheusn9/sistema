import { createClient } from '@supabase/supabase-js';
import { demoCommand, loadDemo } from './demo';
import type { Store, Role, Payload, Result } from './model';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const supabase = url && key ? createClient(url, key) : null;

export async function loadStore(demo: boolean, role: Role): Promise<Store> {
  if (demo) return loadDemo();
  if (!supabase) throw new Error('Configure o Supabase antes de usar a operação compartilhada.');
  const [products, barcodes, orders, items, movements] = await Promise.all([
    supabase.from('products').select('*').order('description').limit(1000),
    supabase.from('product_barcodes').select('*').limit(1000),
    supabase.from('orders').select('*').order('created_at', { ascending: false }).limit(500),
    supabase.from('order_items').select('*').limit(1000),
    role === 'conferente' ? Promise.resolve({ data: [], error: null }) : supabase.from('stock_movements').select('*').order('created_at', { ascending: false }).limit(200),
  ]);
  for (const response of [products, barcodes, orders, items, movements]) if (response.error) throw response.error;
  if (products.data?.length === 1000 || barcodes.data?.length === 1000 || orders.data?.length === 500 || items.data?.length === 1000) throw new Error('O volume ultrapassou a carga desta primeira etapa. A paginação operacional precisa ser implementada antes de continuar; nenhuma conferência será exibida parcialmente.');
  return { products: products.data || [], product_barcodes: barcodes.data || [], orders: orders.data || [], order_items: items.data || [], stock_movements: movements.data || [], events: [] } as Store;
}
export async function command(demo: boolean, action: string, payload: Payload): Promise<Result> {
  if (demo) return demoCommand(action, payload);
  if (!supabase) throw new Error('Supabase não configurado.');
  const { data, error } = await supabase.rpc('wms_command', { p_action: action, p_payload: payload });
  if (error) throw error;
  return data as Result;
}
