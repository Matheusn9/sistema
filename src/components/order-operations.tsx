import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/lib/api';
import { dateTime, type Order } from '@/lib/model';

interface ScanRecord {
  id: string;
  user_id: string;
  code: string;
  result: string;
  undone_at: string | null;
  created_at: string;
}
interface SessionRecord {
  id: string;
  user_id: string;
  started_at: string;
  ended_at: string | null;
  outcome: string | null;
}
interface DivergenceRecord {
  id: string;
  user_id: string;
  reason: string;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
}
interface History {
  scans: ScanRecord[];
  sessions: SessionRecord[];
  divergences: DivergenceRecord[];
  names: Record<string, string>;
}
interface Props {
  order: Order;
  manager: boolean;
  disabled: boolean;
  onRefresh: () => Promise<void>;
}
const scanLabels: Record<string, string> = {
  success: 'Unidade aceita', unknown: 'Código não cadastrado', not_in_order: 'Fora do pedido',
  exceeded: 'Quantidade excedida', undo: 'Bipe desfeito',
};
const sessionLabels: Record<string, string> = {
  paused: 'Pausada', completed: 'Concluída', divergence: 'Divergência', released: 'Liberada pelo gestor',
};
const messageOf = (error: unknown) => error && typeof error === 'object' && 'message' in error
  ? String(error.message) : 'Não foi possível concluir a operação.';

export function OrderOperations({ order, manager, disabled, onRefresh }: Props) {
  const [carrier, setCarrier] = useState(order.carrier);
  const [tracking, setTracking] = useState(order.tracking_code);
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [history, setHistory] = useState<History | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    setCarrier(order.carrier); setTracking(order.tracking_code); setConfirmed(false);
  }, [order.id, order.carrier, order.tracking_code]);

  useEffect(() => {
    let live = true;
    setLoading(true); setError(''); setHistory(null);
    async function load() {
      if (!supabase) throw new Error('Supabase não configurado.');
      const [scans, sessions, divergences] = await Promise.all([
        supabase.from('scan_events').select('id,user_id,code,result,undone_at,created_at')
          .eq('order_id', order.id).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(100),
        supabase.from('conference_sessions').select('id,user_id,started_at,ended_at,outcome')
          .eq('order_id', order.id).order('started_at', { ascending: false }).order('id', { ascending: false }).limit(100),
        supabase.from('divergences').select('id,user_id,reason,resolved_by,resolved_at,created_at')
          .eq('order_id', order.id).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(100),
      ]);
      for (const response of [scans, sessions, divergences]) if (response.error) throw response.error;
      const scanRows = (scans.data || []) as ScanRecord[];
      const sessionRows = (sessions.data || []) as SessionRecord[];
      const divergenceRows = (divergences.data || []) as DivergenceRecord[];
      const ids = [...new Set([
        ...scanRows.map(row => row.user_id), ...sessionRows.map(row => row.user_id),
        ...divergenceRows.flatMap(row => [row.user_id, ...(row.resolved_by ? [row.resolved_by] : [])]),
      ])];
      const names: Record<string, string> = {};
      if (ids.length) {
        const profiles = await supabase.from('profiles').select('id,full_name').in('id', ids);
        if (profiles.error) throw profiles.error;
        for (const profile of profiles.data || []) names[profile.id] = profile.full_name;
      }
      if (live) setHistory({ scans: scanRows, sessions: sessionRows, divergences: divergenceRows, names });
    }
    void load().catch(cause => { if (live) setError(messageOf(cause)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [order.id, order.status, revision]);

  async function dispatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !manager || disabled || savingRef.current || !confirmed || order.status !== 'checked') return;
    savingRef.current = true; setSaving(true); setNotice(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('wms_dispatch', {
        p_order_id: order.id, p_carrier: carrier.trim(), p_tracking_code: tracking.trim(),
      });
      if (rpcError) throw rpcError;
      if (!data?.ok) throw new Error(data?.message || 'Despacho não confirmado.');
      setNotice({ ok: true, message: String(data.message) });
      setConfirmed(false);
      await onRefresh();
      setRevision(value => value + 1);
    } catch (cause) {
      setNotice({ ok: false, message: `${messageOf(cause)} Em caso de perda de conexão, atualize o pedido antes de tentar novamente.` });
    } finally { savingRef.current = false; setSaving(false); }
  }
  const person = (id: string) => history?.names[id]?.trim() || `Usuário ${id.slice(0, 8)}`;

  return <section className="space-y-5 text-foreground" aria-label="Transporte e histórico do pedido">
    {notice && <p role={notice.ok ? 'status' : 'alert'} className={`rounded-xl border p-4 font-semibold ${notice.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-950' : 'border-red-300 bg-red-50 text-red-950'}`}>{notice.message}</p>}
    {manager && order.status === 'checked' && <form onSubmit={dispatch} className="space-y-5 rounded-2xl border border-border bg-card p-6" aria-busy={saving}>
      <div><h2 className="text-xl font-bold">Registrar despacho manual</h2><p className="mt-2 text-sm text-muted-foreground">Use somente após entregar o pacote à transportadora. Esta ação não emite etiqueta de frete, não notifica o cliente e não envia dados ao Bling. O estoque já foi baixado na conferência.</p></div>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="space-y-2 text-sm font-semibold">Transportadora<Input value={carrier} onChange={event => setCarrier(event.target.value)} required maxLength={200} disabled={saving || disabled} /></label>
        <label className="space-y-2 text-sm font-semibold">Código de rastreio (opcional)<Input value={tracking} onChange={event => setTracking(event.target.value)} maxLength={200} autoComplete="off" disabled={saving || disabled} /></label>
      </div>
      <label className="flex min-h-12 items-center gap-3 rounded-xl bg-slate-50 p-4 text-sm font-semibold"><input className="h-5 w-5 shrink-0 accent-sky-600" type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} required disabled={saving || disabled} />Confirmo que este pedido foi entregue à transportadora e que os dados acima estão corretos.</label>
      <Button type="submit" disabled={saving || disabled || !confirmed || !carrier.trim()}>{saving ? 'Registrando…' : 'Confirmar despacho'}</Button>
    </form>}
    {order.status === 'shipped' && <div role="status" className="rounded-2xl border border-teal-300 bg-teal-50 p-6 text-teal-950"><h2 className="text-xl font-bold">Pedido despachado</h2><p className="mt-2 break-words">{order.carrier} · Rastreio: {order.tracking_code || 'Não informado'}</p><p className="mt-2 text-sm">Registro manual no WMS, sem confirmação de entrega ao destinatário ou sincronização com o ERP.</p></div>}
    <section className="space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-6" aria-busy={loading}>
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-bold">Histórico de conferência</h2><p className="mt-2 text-sm text-muted-foreground">Até 100 registros mais recentes de cada categoria, em ordem decrescente. {manager ? 'Visão das ocorrências de todos os conferentes.' : 'Sua visão contém apenas as ocorrências permitidas pelo seu perfil.'}</p></div><Button variant="secondary" disabled={loading || saving || disabled} onClick={() => setRevision(value => value + 1)}>Atualizar histórico</Button></div>
      {loading && <p role="status" className="rounded-xl bg-slate-50 p-6 text-center text-muted-foreground">Carregando registros…</p>}
      {error && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-red-950">Histórico indisponível: {error}</p>}
      {history && <>
        <section className="space-y-3" aria-label="Divergências"><h3 className="text-lg font-bold">Divergências</h3>{history.divergences.length ? history.divergences.map(row => <article key={row.id} className={`rounded-xl border p-4 ${row.resolved_at ? 'border-border bg-slate-50' : 'border-amber-300 bg-amber-50 text-amber-950'}`}><div className="flex flex-wrap justify-between gap-2 text-sm"><p className="font-bold">{row.resolved_at ? 'Resolvida por liberação' : 'Pendente'}</p><p>{dateTime(row.created_at)} · {person(row.user_id)}</p></div><p className="mt-3 whitespace-pre-wrap break-words">{row.reason}</p>{row.resolved_at && <p className="mt-3 text-xs text-muted-foreground">Liberação: {dateTime(row.resolved_at)}{row.resolved_by ? ` · ${person(row.resolved_by)}` : ''}. A liberação permite retomar a conferência; não finaliza o pedido.</p>}</article>) : <p className="rounded-xl bg-slate-50 p-4 text-sm text-muted-foreground">Nenhuma divergência visível para seu perfil.</p>}</section>
        <details className="rounded-xl border border-border p-4"><summary className="min-h-10 cursor-pointer font-bold">Sessões de conferência ({history.sessions.length})</summary><div className="mt-3 overflow-x-auto"><table className="w-full"><thead className="bg-slate-50"><tr><th scope="col">Conferente</th><th scope="col">Início</th><th scope="col">Fim</th><th scope="col">Resultado</th></tr></thead><tbody>{history.sessions.map(row => <tr key={row.id}><td>{person(row.user_id)}</td><td className="whitespace-nowrap">{dateTime(row.started_at)}</td><td className="whitespace-nowrap">{dateTime(row.ended_at)}</td><td className="font-semibold">{row.outcome ? sessionLabels[row.outcome] || row.outcome : 'Em andamento'}</td></tr>)}</tbody></table>{!history.sessions.length && <p className="p-4 text-center text-sm text-muted-foreground">Nenhuma sessão visível para seu perfil.</p>}</div></details>
        <details className="rounded-xl border border-border p-4"><summary className="min-h-10 cursor-pointer font-bold">Leituras e desfazimentos ({history.scans.length})</summary><div className="mt-3 overflow-x-auto"><table className="w-full"><thead className="bg-slate-50"><tr><th scope="col">Data</th><th scope="col">Conferente</th><th scope="col">Código</th><th scope="col">Resultado</th></tr></thead><tbody>{history.scans.map(row => <tr key={row.id}><td className="whitespace-nowrap text-sm">{dateTime(row.created_at)}</td><td className="text-sm">{person(row.user_id)}</td><td className="max-w-xs break-all font-mono text-sm">{row.code}</td><td className={`font-semibold ${row.result === 'success' ? 'text-emerald-700' : row.result === 'undo' ? 'text-slate-700' : 'text-red-700'}`}>{scanLabels[row.result] || row.result}{row.undone_at && <p className="mt-1 text-xs font-normal text-muted-foreground">Desfeito em {dateTime(row.undone_at)}</p>}</td></tr>)}</tbody></table>{!history.scans.length && <p className="p-4 text-center text-sm text-muted-foreground">Nenhuma leitura visível para seu perfil.</p>}</div></details>
        <p className="text-xs text-muted-foreground">Horários em São Paulo. Esta consulta exibe registros da conferência; não é um histórico de transporte ou de alterações de acesso. Use Atualizar histórico para consultar novas leituras.</p>
      </>}
    </section>
  </section>;
}
