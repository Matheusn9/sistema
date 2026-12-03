import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { exportOrders } from '@/lib/export-orders';
import { money, statusLabels, today, type Order, type Status, type Store } from '@/lib/model';

interface DashboardProps {
  store: Store;
  date: string;
  channel: string;
  carrier: string;
  manager: boolean;
  disabled: boolean;
  onDateChange: (value: string) => void;
  onChannelChange: (value: string) => void;
  onCarrierChange: (value: string) => void;
  onOrders: (status?: Status) => void;
  onOrder: (order: Order) => void;
  onStock: () => void;
  onRefresh: () => Promise<void>;
}

const statuses: Status[] = ['awaiting', 'checking', 'checked', 'shipped', 'divergence', 'cancelled'];
const statusColors: Record<Status, string> = {
  awaiting: 'bg-slate-500',
  checking: 'bg-sky-600',
  checked: 'bg-emerald-600',
  shipped: 'bg-teal-700',
  divergence: 'bg-red-600',
  cancelled: 'bg-slate-300',
};
const isDone = (order: Order) => order.status === 'checked' || order.status === 'shipped';
const isPending = (order: Order) => ['awaiting', 'checking', 'divergence'].includes(order.status);
const number = (value: number) => value.toLocaleString('pt-BR');
const shortDate = (value: string) => `${value.slice(8, 10)}/${value.slice(5, 7)}`;
function duration(value: number) {
  const seconds = Math.round(value);
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}min ${seconds % 60}s`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}min`;
}
function DashboardArrow() {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="ml-1 inline-block h-4 w-4 shrink-0 align-middle"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>;
}
function groupOrders(orders: Order[], field: 'channel' | 'carrier') {
  const groups = new Map<string, { name: string; total: number; pending: number }>();
  for (const order of orders) {
    const name = order[field] || 'Não informado';
    const group = groups.get(name) || { name, total: 0, pending: 0 };
    group.total++;
    if (isPending(order)) group.pending++;
    groups.set(name, group);
  }
  return [...groups.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'pt-BR'));
}

export function Dashboard({ store, date, channel, carrier, manager, disabled, onDateChange, onChannelChange, onCarrierChange, onOrders, onOrder, onStock, onRefresh }: DashboardProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const blocked = disabled || refreshing;

  async function refreshDashboard() {
    setRefreshing(true);
    setFeedback(null);
    try {
      await onRefresh();
    } catch (error) {
      setFeedback({ ok: false, message: error instanceof Error ? error.message : 'Não foi possível atualizar o painel. Tente novamente.' });
    } finally {
      setRefreshing(false);
    }
  }
  const segmentOrders = store.orders.filter(order => (!channel || order.channel === channel) && (!carrier || order.carrier === carrier));
  const orders = segmentOrders.filter(order => !date || order.order_date === date);
  const counts = Object.fromEntries(statuses.map(status => [status, orders.filter(order => order.status === status).length])) as Record<Status, number>;
  const validOrders = orders.filter(order => order.status !== 'cancelled');
  const done = orders.filter(isDone);
  const pending = orders.filter(isPending);
  const completion = validOrders.length ? Math.round(done.length / validOrders.length * 100) : null;
  const durations = done.map(order => order.duration_seconds).filter((value): value is number => value !== null && Number.isFinite(value) && value >= 0);
  const averageDuration = durations.length ? durations.reduce((sum, value) => sum + value, 0) / durations.length : null;
  const orderIds = new Set(validOrders.map(order => order.id));
  const items = store.order_items.filter(item => orderIds.has(item.order_id));
  const expected = items.reduce((sum, item) => sum + item.quantity, 0);
  const scanned = items.reduce((sum, item) => sum + item.scanned, 0);
  const matched = items.reduce((sum, item) => sum + Math.min(Math.max(0, item.scanned), item.quantity), 0);
  const remaining = items.reduce((sum, item) => sum + Math.max(0, item.quantity - item.scanned), 0);
  const unitProgress = expected ? Math.min(100, Math.max(0, matched / expected * 100)) : 0;
  const previousPending = pending.filter(order => order.order_date < today());
  const shippingProgress = validOrders.length ? Math.round(counts.shipped / validOrders.length * 100) : null;
  const readyToShip = orders.filter(order => order.status === 'checked')
    .sort((a, b) => (a.finished_at || a.order_date).localeCompare(b.finished_at || b.order_date))
    .slice(0, 5);
  const channels = groupOrders(orders, 'channel');
  const carriers = groupOrders(orders, 'carrier');
  const lowStock = store.products.filter(product => product.stock <= 0 || product.stock < product.min_stock)
    .sort((a, b) => a.stock - b.stock || a.sku.localeCompare(b.sku, 'pt-BR'));
  const anchor = date || today();
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(`${anchor}T12:00:00Z`);
    day.setUTCDate(day.getUTCDate() - (6 - index));
    const key = day.toISOString().slice(0, 10);
    const dayOrders = segmentOrders.filter(order => order.order_date === key);
    return { key, total: dayOrders.length, done: dayOrders.filter(isDone).length };
  });
  const maxDay = Math.max(1, ...days.map(day => day.total));
  const oldest = [...pending].sort((a, b) => a.order_date.localeCompare(b.order_date) || a.number.localeCompare(b.number, 'pt-BR', { numeric: true })).slice(0, 5);

  return <section className="space-y-6 rounded-2xl bg-violet-50 p-4 text-foreground sm:p-6 [&_.border-border]:border-violet-200 [&_.text-primary]:text-violet-700 [&_.bg-primary]:bg-violet-700 [&_.bg-primary:hover]:bg-violet-800 [&_.bg-sky-600]:bg-violet-600 [&_.bg-sky-400]:bg-violet-400 [&_.bg-sky-50]:bg-violet-100 [&_.border-sky-200]:border-violet-200 [&_.text-sky-950]:text-violet-950 [&_.text-sky-900]:text-violet-900 [&_.ring-sky-500]:ring-violet-500 [&_.bg-slate-950]:bg-violet-950 [&_.bg-slate-700]:bg-violet-800 [&_.text-slate-300]:text-violet-200" aria-labelledby="dashboard-title" aria-busy={refreshing}>
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <p className="text-sm font-bold uppercase tracking-wider text-primary">Visão da operação</p>
        <h1 id="dashboard-title" className="mt-1 text-3xl font-bold">Dashboard de expedição</h1>
        <p className="mt-2 text-muted-foreground">Acompanhe a fila, identifique pendências e mantenha a bancada em movimento.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        {manager && <Button variant="secondary" disabled={blocked || !orders.length} onClick={() => {
          try {
            exportOrders(orders, store.order_items);
            setFeedback({ ok: true, message: 'CSV gerado com todos os status dos filtros deste painel. Contém dados de clientes; compartilhe apenas com pessoas autorizadas.' });
          } catch (error) {
            setFeedback({ ok: false, message: error instanceof Error ? error.message : 'Não foi possível exportar os pedidos.' });
          }
        }}>Exportar pedidos CSV</Button>}
        <Button variant="secondary" disabled={blocked} onClick={() => { void refreshDashboard(); }}>{refreshing ? 'Atualizando…' : 'Atualizar dados'}</Button>
        <Button disabled={blocked} onClick={() => onOrders()}>Ir para expedição <DashboardArrow /></Button>
      </div>
    </div>

    {feedback && <div role={feedback.ok ? 'status' : 'alert'} className={`rounded-xl border p-4 text-sm font-semibold ${feedback.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-950' : 'border-red-300 bg-red-50 text-red-950'}`}>{feedback.message}</div>}

    <section aria-label="Filtros do dashboard" className="space-y-4 rounded-2xl border border-border bg-card p-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="space-y-2 text-sm font-semibold">Data de emissão<Input type="date" value={date} onChange={event => onDateChange(event.target.value)} /></label>
        <label className="space-y-2 text-sm font-semibold">Canal<select className="block min-h-12 w-full" value={channel} onChange={event => onChannelChange(event.target.value)}><option value="">Todos os canais</option>{[...new Set(store.orders.map(order => order.channel))].filter(Boolean).sort().map(value => <option key={value} value={value}>{value}</option>)}</select></label>
        <label className="space-y-2 text-sm font-semibold">Transportadora<select className="block min-h-12 w-full" value={carrier} onChange={event => onCarrierChange(event.target.value)}><option value="">Todas as transportadoras</option>{[...new Set(store.orders.map(order => order.carrier))].filter(Boolean).sort().map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="text-sm text-muted-foreground">{date ? `Emissão em ${shortDate(date)}/${date.slice(0, 4)}` : 'Todas as datas carregadas'} · {number(orders.length)} pedidos. Os atalhos preservam estes filtros.</p>
        <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => onDateChange(today())}>Hoje</Button><Button variant="secondary" onClick={() => { onDateChange(''); onChannelChange(''); onCarrierChange(''); }}>Limpar filtros</Button></div>
      </div>
    </section>

    {!orders.length && <div role="status" className="rounded-2xl border border-sky-200 bg-sky-50 p-6 text-sky-950"><h2 className="text-lg font-bold">Nenhum pedido neste recorte</h2><p className="mt-2">Ajuste os filtros ou acesse a Expedição para importar pedidos. Os indicadores abaixo não incluem dados fictícios adicionais.</p></div>}

    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <article className="rounded-2xl border border-border bg-card p-5"><h2 className="text-sm font-semibold text-muted-foreground">Pedidos no recorte</h2><p className="mt-3 text-4xl font-bold tabular-nums">{number(orders.length)}</p><p className="mt-3 text-sm text-muted-foreground">{number(counts.cancelled)} cancelados incluídos</p>{manager && <p className="mt-1 text-sm font-semibold">{money(validOrders.reduce((sum, order) => sum + order.total, 0))} em pedidos não cancelados</p>}</article>
      <article className="rounded-2xl border border-border bg-card p-5"><h2 className="text-sm font-semibold text-muted-foreground">Pendentes de conferência</h2><p className="mt-3 text-4xl font-bold tabular-nums text-primary">{number(pending.length)}</p><p className="mt-3 text-sm text-muted-foreground">Aguardando, em conferência ou com divergência</p></article>
      <article className="rounded-2xl border border-border bg-card p-5"><h2 className="text-sm font-semibold text-muted-foreground">Conferência concluída</h2><p className="mt-3 text-4xl font-bold tabular-nums text-emerald-700">{completion === null ? '—' : `${completion}%`}</p><p className="mt-3 text-sm text-muted-foreground">{number(done.length)} de {number(validOrders.length)} pedidos não cancelados, incluindo despachados</p></article>
      <article className="rounded-2xl border border-border bg-card p-5"><h2 className="text-sm font-semibold text-muted-foreground">Tempo médio de conferência</h2><p className="mt-3 text-4xl font-bold tabular-nums">{averageDuration === null ? '—' : duration(averageDuration)}</p><p className="mt-3 text-sm text-muted-foreground">{durations.length ? `${number(durations.length)} pedidos concluídos com tempo registrado` : 'Sem tempos de conclusão registrados'}</p></article>
    </div>

    <section aria-label="Prioridades da expedição" className="grid gap-4 lg:grid-cols-3">
      <article className="flex flex-col rounded-2xl border border-sky-200 bg-sky-50 p-5 text-sky-950">
        <h2 className="text-base font-bold">Prontos para despacho</h2>
        <p className="mt-3 text-4xl font-bold tabular-nums">{number(counts.checked)}</p>
        <p className="mb-5 mt-3 text-sm">Pedidos conferidos que ainda aguardam o registro de despacho.</p>
        <Button className="mt-auto" variant="secondary" disabled={blocked || !counts.checked} onClick={() => onOrders('checked')}>Ver pedidos conferidos <DashboardArrow /></Button>
      </article>
      <article className="flex flex-col rounded-2xl border border-teal-200 bg-teal-50 p-5 text-teal-950">
        <h2 className="text-base font-bold">Despachados no recorte</h2>
        <p className="mt-3 text-4xl font-bold tabular-nums">{number(counts.shipped)}</p>
        <p className="mb-5 mt-3 text-sm">{shippingProgress === null ? 'Sem pedidos não cancelados para calcular a taxa.' : `${shippingProgress}% dos pedidos não cancelados. O filtro usa a emissão, não a data de despacho.`}</p>
        <Button className="mt-auto" variant="secondary" disabled={blocked || !counts.shipped} onClick={() => onOrders('shipped')}>Consultar despachados <DashboardArrow /></Button>
      </article>
      <article className={`rounded-2xl border p-5 ${previousPending.length ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-border bg-card'}`}>
        <h2 className="text-base font-bold">Pendências de dias anteriores</h2>
        <p className="mt-3 text-4xl font-bold tabular-nums">{number(previousPending.length)}</p>
        <p className="mt-3 text-sm">Pedidos do recorte emitidos antes de hoje e ainda não conferidos. Não representa atraso de entrega ou prazo contratado.</p>
        {date && <Button className="mt-4" variant="secondary" disabled={blocked} onClick={() => onDateChange('')}>Analisar todas as datas</Button>}
      </article>
    </section>

    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6" aria-labelledby="status-title">
        <h2 id="status-title" className="text-xl font-bold">Fila por status</h2><p className="mt-1 text-sm text-muted-foreground">Selecione uma situação para ver os pedidos.</p>
        <div className="mt-5 space-y-2">{statuses.map(status => <button key={status} disabled={blocked} onClick={() => onOrders(status)} className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-border px-4 py-3 text-left hover:bg-slate-50 disabled:opacity-50"><span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-full ${statusColors[status]}`} /><span className="flex-1 font-semibold">{statusLabels[status]}</span><span className="text-xl font-bold tabular-nums">{number(counts[status])}</span><span className="w-12 text-right text-xs text-muted-foreground">{orders.length ? Math.round(counts[status] / orders.length * 100) : 0}%</span><DashboardArrow /></button>)}</div>
      </section>
      <section className="flex flex-col rounded-2xl border border-border bg-card p-5 sm:p-6" aria-labelledby="units-title">
        <h2 id="units-title" className="text-xl font-bold">Progresso das unidades</h2><p className="mt-1 text-sm text-muted-foreground">Quantidades dos pedidos não cancelados no recorte.</p>
        <div className="my-6 rounded-2xl bg-slate-950 p-6 text-white"><p className="text-sm font-semibold text-slate-300">Unidades bipadas / esperadas</p><p className="mt-3 text-4xl font-bold tabular-nums">{number(scanned)} <span className="text-xl text-slate-300">/ {number(expected)}</span></p><div role="progressbar" aria-label="Unidades conferidas" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(unitProgress)} className="mt-5 h-4 overflow-hidden rounded-full bg-slate-700"><div className="h-full rounded-full bg-sky-400 transition-all" style={{ width: `${unitProgress}%` }} /></div><p className="mt-3 text-sm text-slate-300">{number(remaining)} unidades ainda não bipadas</p></div>
        <div className={`rounded-xl border p-5 ${counts.divergence ? 'border-red-300 bg-red-50 text-red-950' : 'border-emerald-200 bg-emerald-50 text-emerald-950'}`}><h3 className="text-lg font-bold">{counts.divergence ? `${number(counts.divergence)} pedidos com divergência` : 'Nenhuma divergência no recorte'}</h3><p className="mt-2 text-sm">{counts.divergence ? 'Revise as ocorrências antes de retomar a conferência. A liberação continua restrita aos gestores.' : 'Acompanhe a fila para identificar novas ocorrências.'}</p>{counts.divergence > 0 && <Button className="mt-4" variant="secondary" disabled={blocked} onClick={() => onOrders('divergence')}>Ver divergências</Button>}</div>
        <p className="mt-5 text-sm text-muted-foreground">Unidades bipadas não significam pedido finalizado. A conclusão continua exigindo validação na bancada.</p>
      </section>
    </div>

    <section className="rounded-2xl border border-border bg-card p-5 sm:p-6" aria-labelledby="trend-title">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 id="trend-title" className="text-xl font-bold">Pedidos por emissão · 7 dias</h2><p className="mt-1 text-sm text-muted-foreground">De {shortDate(days[0].key)} a {shortDate(anchor)} · mantém canal e transportadora. Clique em um dia para filtrar o painel.</p></div><span className="rounded-full bg-sky-50 px-3 py-2 text-sm font-semibold text-sky-900">{number(days.reduce((sum, day) => sum + day.total, 0))} pedidos</span></div>
      <div className="mt-6 grid grid-cols-7 gap-1 sm:gap-4">{days.map(day => <button key={day.key} aria-pressed={date === day.key} aria-label={`${shortDate(day.key)}: ${day.total} pedidos, ${day.done} conferidos ou despachados. Filtrar esta data.`} onClick={() => onDateChange(day.key)} className={`flex min-w-0 flex-col items-center rounded-xl px-1 pb-3 pt-2 hover:bg-sky-50 ${date === day.key ? 'bg-sky-50 ring-2 ring-inset ring-sky-500' : 'bg-slate-50'}`}><span className="mb-2 text-sm font-bold tabular-nums">{number(day.total)}</span><span className="flex h-32 w-full items-end justify-center border-b border-slate-200"><span className="w-5 rounded-t-md bg-sky-600 sm:w-10" style={{ height: `${day.total / maxDay * 100}%` }} /></span><span className="mt-3 text-xs font-semibold sm:text-sm">{shortDate(day.key)}</span></button>)}</div>
      <p className="mt-4 text-xs text-muted-foreground">Volume de pedidos pela emissão da NF-e, incluindo cancelados; não representa conclusões realizadas em cada dia.</p>
    </section>

    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6" aria-labelledby="channels-title"><h2 id="channels-title" className="text-xl font-bold">Pedidos por canal</h2><p className="mt-1 text-sm text-muted-foreground">Os cinco maiores canais no recorte atual.</p><div className="mt-5 space-y-5">{channels.slice(0, 5).map(group => <div key={group.name}><div className="flex items-center justify-between gap-3 text-sm"><p className="break-words font-semibold">{group.name}</p><span className="shrink-0 font-bold tabular-nums">{number(group.total)} · {Math.round(group.total / orders.length * 100)}%</span></div><div aria-hidden="true" className="mt-2 h-3 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-sky-600" style={{ width: `${group.total / orders.length * 100}%` }} /></div></div>)}{!channels.length && <p className="rounded-xl bg-slate-50 p-6 text-center text-muted-foreground">Nenhum canal para exibir.</p>}{channels.length > 5 && <p className="text-sm text-muted-foreground">Outros canais: {number(channels.slice(5).reduce((sum, group) => sum + group.total, 0))} pedidos.</p>}</div></section>
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-6" aria-labelledby="carriers-title"><h2 id="carriers-title" className="text-xl font-bold">Carga por transportadora</h2><p className="mt-1 text-sm text-muted-foreground">As cinco maiores por volume. Pendentes ainda precisam concluir a conferência.</p><ul className="mt-5 space-y-3">{carriers.slice(0, 5).map(group => <li key={group.name} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4"><p className="min-w-0 break-words font-semibold">{group.name}</p><div className="text-right"><p className="font-bold tabular-nums">{number(group.total)} pedidos</p><p className="text-sm text-muted-foreground">{number(group.pending)} pendentes</p></div></li>)}</ul>{!carriers.length && <p className="mt-5 rounded-xl bg-slate-50 p-6 text-center text-muted-foreground">Nenhuma transportadora para exibir.</p>}{carriers.length > 5 && <p className="mt-4 text-sm text-muted-foreground">Outras transportadoras: {number(carriers.slice(5).reduce((sum, group) => sum + group.total, 0))} pedidos.</p>}</section>
    </div>

    <section className="overflow-hidden rounded-2xl border border-border bg-card" aria-labelledby="pending-title"><div className="p-5 sm:p-6"><h2 id="pending-title" className="text-xl font-bold">Pendências mais antigas</h2><p className="mt-1 text-sm text-muted-foreground">Até cinco pedidos do recorte, ordenados pela data de emissão. Os detalhes abrem sem iniciar ou reservar a conferência.</p></div>{oldest.length ? <div className="overflow-x-auto"><table className="w-full"><thead className="bg-slate-50"><tr><th scope="col">Pedido / cliente</th><th scope="col">Emissão</th><th scope="col">Status</th><th scope="col">Ação</th></tr></thead><tbody>{oldest.map(order => <tr key={order.id}><td><p className="font-bold">#{order.number}</p><p className="text-sm text-muted-foreground">{order.customer_name}</p></td><td className="whitespace-nowrap text-sm">{shortDate(order.order_date)}/{order.order_date.slice(0, 4)}</td><td><span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${order.status === 'divergence' ? 'bg-red-100 text-red-900' : 'bg-sky-50 text-sky-900'}`}>{statusLabels[order.status]}</span></td><td><Button variant="secondary" disabled={blocked} aria-label={`Ver detalhes do pedido ${order.number}`} onClick={() => onOrder(order)}>Ver detalhes</Button></td></tr>)}</tbody></table></div> : <p className="mx-5 mb-5 rounded-xl bg-emerald-50 p-6 text-center text-emerald-950">Nenhuma conferência pendente nos filtros selecionados.</p>}</section>

    {manager && <section className="rounded-2xl border border-border bg-card p-5 sm:p-6" aria-labelledby="stock-alert-title"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 id="stock-alert-title" className="text-xl font-bold">Atenção ao estoque <span className="ml-2 rounded-full bg-amber-100 px-3 py-1 text-base text-amber-950">{number(lowStock.length)}</span></h2><p className="mt-1 text-sm text-muted-foreground">Catálogo carregado completo, independente dos filtros de pedidos. Produtos sem saldo ou abaixo do mínimo.</p></div><Button variant="secondary" disabled={blocked} onClick={onStock}>Gerenciar estoque</Button></div>{lowStock.length ? <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{lowStock.slice(0, 6).map(product => <article key={product.id} className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950"><p className="font-mono text-sm font-bold">{product.sku}</p><h3 className="mt-1 font-semibold">{product.description}</h3><p className="mt-3 text-sm">Saldo: <strong>{number(product.stock)}</strong> · Mínimo: {number(product.min_stock)}</p><p className="mt-1 text-xs">{product.stock <= 0 ? 'Sem saldo disponível' : 'Abaixo do mínimo'} · {product.location || 'Localização não definida'}</p></article>)}</div> : <p className="mt-5 rounded-xl bg-emerald-50 p-6 text-center text-emerald-950">Nenhum produto sem saldo ou abaixo do mínimo.</p>}{lowStock.length > 6 && <p className="mt-4 text-sm text-muted-foreground">Exibindo 6 de {number(lowStock.length)} alertas. Consulte o catálogo para ver todos os produtos.</p>}</section>}
    <section className="overflow-hidden rounded-2xl border border-border bg-card" aria-labelledby="dispatch-title">
      <div className="flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6">
        <div><h2 id="dispatch-title" className="text-xl font-bold">Próximos despachos</h2><p className="mt-1 text-sm text-muted-foreground">Até cinco pedidos conferidos do recorte, priorizando a conclusão mais antiga. Sem horário registrado, usa a emissão.</p></div>
        <Button variant="secondary" disabled={blocked || !counts.checked} onClick={() => onOrders('checked')}>Ver todos os conferidos</Button>
      </div>
      {readyToShip.length ? <ul className="divide-y divide-border">{readyToShip.map(order => <li key={order.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6">
        <div className="min-w-0 flex-1"><p className="font-bold">Pedido #{order.number}</p><p className="break-words text-sm text-muted-foreground">{order.customer_name}</p><p className="mt-1 break-words text-sm">{order.carrier || 'Transportadora não informada'} · {order.tracking_code ? `Rastreio: ${order.tracking_code}` : 'Sem rastreio'}</p></div>
        <Button variant="secondary" disabled={blocked} aria-label={`Ver detalhes do pedido conferido ${order.number}`} onClick={() => onOrder(order)}>Ver detalhes <DashboardArrow /></Button>
      </li>)}</ul> : <p className="mx-5 mb-5 rounded-xl bg-slate-50 p-6 text-center text-muted-foreground">Nenhum pedido conferido aguardando despacho neste recorte.</p>}
      <p className="border-t border-border p-5 text-xs text-muted-foreground">O registro manual de despacho fica nos detalhes, disponível para gestores no ambiente compartilhado. Abrir um pedido não altera seu status nem seu estoque.</p>
    </section>
    <p className="text-center text-xs leading-relaxed text-muted-foreground">Indicadores calculados com os dados carregados pelo WMS. As taxas usam o status atual dos pedidos emitidos no recorte, não a data de conclusão ou despacho. Despachos registrados no WMS não confirmam entrega ao destinatário. Sem métricas ou sincronização com o Bling neste painel.</p>
  </section>;
}
