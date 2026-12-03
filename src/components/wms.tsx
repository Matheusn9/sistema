import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { User } from '@supabase/supabase-js';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { OrderLabel } from '@/components/order-label';
import { Dashboard } from '@/components/dashboard';
import { OrderOperations } from '@/components/order-operations';
import { UserAdministration } from '@/components/user-administration';
import { exportOrders } from '@/lib/export-orders';
import { command, loadStore, supabase } from '@/lib/api';
import { resetDemo } from '@/lib/demo';
import { parseInvoice } from '@/lib/xml';
import { dateTime, emptyStore, money, statusLabels, today, type Order, type Payload, type Role, type Status } from '@/lib/model';

const messageOf = (e: unknown) => e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String(e.message) : 'Não foi possível concluir a operação.';
function beep(ok: boolean) {
  try {
    const context = new AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = ok ? 'sine' : 'square'; oscillator.frequency.value = ok ? 880 : 180;
    gain.gain.value = 0.08; oscillator.connect(gain); gain.connect(context.destination);
    oscillator.start(); oscillator.stop(context.currentTime + (ok ? 0.1 : 0.25));
    oscillator.onended = () => { void context.close(); };
  } catch { /* O retorno visual permanece disponível quando o navegador bloqueia áudio. */ }
}
function Badge({ status }: { status: Status }) {
  const color = status === 'checked' || status === 'shipped' ? 'bg-emerald-100 text-emerald-900' : status === 'divergence' ? 'bg-red-100 text-red-900' : status === 'checking' ? 'bg-sky-100 text-sky-900' : 'bg-slate-100 text-slate-700';
  return <span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${color}`}>{statusLabels[status]}</span>;
}

function ModuleIcon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    dashboard: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    orders: 'M3 17H2V5h12v12H7 M14 9h4l4 4v4h-2 M14 17h2 M18 9v4h4 M7 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0 M20 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
    products: 'M12 3 3 8v9l9 5 9-5V8z M3 8l9 5 9-5 M12 13v9 M7.5 5.5l9 5v4',
    stock: 'M3 21V8l9-5 9 5v13 M1 21h22 M7 21V11h10v10 M7 15h10 M7 18h10',
    awaiting: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l3 2',
    checking: 'M8 3H3v5 M16 3h5v5 M3 16v5h5 M21 16v5h-5 M7 8v8 M10 8v8 M14 8v8 M17 8v8',
    checked: 'M9 3h6v4H9z M9 5H5v16h14V5h-4 M8 14l3 3 5-6',
    shipped: 'M3 7h11v13H3z M3 11h11 M7 7v4 M16 7h6 M19 4l3 3-3 3',
    divergence: 'M12 3 2 21h20z M12 9v5 M12 17v1',
    cancelled: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M9 9l6 6 M15 9l-6 6',
    users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M16 3a4 4 0 0 1 0 8 M22 21v-2a4 4 0 0 0-3-3.87',
  };
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 shrink-0"><path d={paths[name]} /></svg>;
}

export function Wms() {
  const [demo, setDemo] = useState(!supabase);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role | null>(!supabase ? 'admin' : null);
  const [authLoading, setAuthLoading] = useState(!!supabase);
  const [signup, setSignup] = useState(false);
  const [store, setStore] = useState(emptyStore);
  const [section, setSection] = useState<'dashboard' | 'orders' | 'products' | 'stock' | 'users'>('dashboard');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [labelOpen, setLabelOpen] = useState(false);
  const closeLabel = useCallback(() => setLabelOpen(false), []);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(0);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [search, setSearch] = useState('');
  const [date, setDate] = useState(today);
  const [status, setStatus] = useState('');
  const [channel, setChannel] = useState('');
  const [carrier, setCarrier] = useState('');
  const [tab, setTab] = useState<'open' | 'done'>('open');
  const [code, setCode] = useState('');
  const [flash, setFlash] = useState(0);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const scanRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const queue = useRef(Promise.resolve());
  const generation = useRef(0);
  const manager = role === 'admin' || role === 'supervisor';
  const operatorId = demo ? 'demo-user' : user?.id;
  const active = store.orders.find(o => o.id === activeId);
  const activeItems = store.order_items.filter(i => i.order_id === activeId);
  const checking = active?.status === 'checking' && active.locked_by === operatorId;
  const expected = activeItems.reduce((sum, i) => sum + i.quantity, 0);
  const scanned = activeItems.reduce((sum, i) => sum + i.scanned, 0);
  const canFinish = checking && expected > 0 && activeItems.every(i => i.quantity === i.scanned);
  const disabled = busy || pending > 0;

  useEffect(() => {
    if (!supabase) return;
    let live = true;
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!live) return;
      if (error) setNotice({ ok: false, message: error.message });
      setUser(data.session?.user || null); setAuthLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (live) { setUser(session?.user || null); setAuthLoading(false); }
    });
    return () => { live = false; data.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    let live = true;
    setActiveId(null); setLabelOpen(false); setSection('dashboard'); setStore(emptyStore()); setLoaded(false);
    generation.current++;
    if (demo) { setRole('admin'); return; }
    setRole(null);
    if (user && supabase) void supabase.from('profiles').select('role').eq('id', user.id).single().then(({ data, error }) => {
      if (!live) return;
      if (error) setNotice({ ok: false, message: `Perfil não disponível. Verifique a aplicação da migration: ${error.message}` });
      else setRole(data.role as Role);
    });
    return () => { live = false; };
  }, [demo, user?.id]);

  const refresh = useCallback(async () => {
    if (!role) return;
    const version = ++generation.current;
    try {
      const data = await loadStore(demo, role);
      if (version === generation.current) { setStore(data); setLoaded(true); }
    } catch (e) {
      if (version === generation.current) { setLoaded(false); setNotice({ ok: false, message: messageOf(e) }); }
    }
  }, [demo, role]);

  useEffect(() => { void refresh(); }, [refresh, refreshVersion]);
  useEffect(() => {
    if (demo || !supabase || !role) return;
    const connection = supabase.channel(`wms-${user?.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => { void refresh(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_items' }, () => { void refresh(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => { void refresh(); })
      .subscribe();
    const poll = window.setInterval(() => { void refresh(); }, 30000);
    return () => { clearInterval(poll); void supabase?.removeChannel(connection); };
  }, [demo, role, user?.id, refresh]);
  useEffect(() => {
    if (activeId && checking) scanRef.current?.focus();
    else if (!activeId && section === 'orders') searchRef.current?.focus();
  }, [activeId, checking, section, loaded]);

  async function run(action: string, payload: Payload) {
    setBusy(true);
    try {
      const result = await command(demo, action, payload);
      setNotice(result);
      if (action === 'scan' || action === 'finish') { beep(result.ok); if (result.ok) setFlash(n => n + 1); }
      await refresh();
      return result.ok;
    } catch (e) { setNotice({ ok: false, message: messageOf(e) }); if (action === 'scan' || action === 'finish') beep(false); return false; }
    finally { setBusy(false); }
  }
  async function openOrder(order: Order) {
    if (['checked', 'shipped', 'cancelled', 'divergence'].includes(order.status)) { setActiveId(order.id); return; }
    if (await run('start', { order_id: order.id })) { setActiveId(order.id); setCode(''); }
  }
  async function pause() {
    if (active && await run('pause', { order_id: active.id })) { setActiveId(null); setSearch(''); }
  }
  function scan(event: FormEvent) {
    event.preventDefault();
    const value = code.trim();
    if (!value || !active || !checking) return;
    const orderId = active.id;
    setCode(''); setPending(n => n + 1);
    queue.current = queue.current.then(async () => {
      try { await run('scan', { order_id: orderId, code: value }); }
      finally { setPending(n => n - 1); scanRef.current?.focus(); }
    });
  }
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!checking || disabled) return;
      if (event.key === 'F2') { event.preventDefault(); scanRef.current?.focus(); }
      if (event.key === 'F4') { event.preventDefault(); void run('undo', { order_id: activeId }); }
      if (event.key === 'F8') { event.preventDefault(); void pause(); }
      if (event.key === 'F9') { event.preventDefault(); if (canFinish) void run('finish', { order_id: activeId }); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });

  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!supabase) return;
    const values = new FormData(event.currentTarget);
    const credentials = { email: String(values.get('email')).trim(), password: String(values.get('password')) };
    setBusy(true);
    try {
      const response = signup ? await supabase.auth.signUp({ ...credentials, options: { data: { full_name: String(values.get('name') || '').trim() } } }) : await supabase.auth.signInWithPassword(credentials);
      if (response.error) throw response.error;
      if (signup) setNotice({ ok: true, message: 'Cadastro solicitado. Se a confirmação estiver habilitada, confira seu e-mail antes de entrar. Novas contas recebem o perfil Conferente.' });
    } catch (e) { setNotice({ ok: false, message: messageOf(e) }); }
    finally { setBusy(false); }
  }
  async function importFiles(files: FileList | null) {
    if (!files) return;
    if (files.length > 20) { setNotice({ ok: false, message: 'Selecione no máximo 20 arquivos por importação.' }); return; }
    setBusy(true); let count = 0; const errors: string[] = [];
    for (const file of Array.from(files)) {
      try { const result = await command(demo, 'import', await parseInvoice(file)); if (!result.ok) throw new Error(result.message); count++; }
      catch (e) { errors.push(`${file.name}: ${messageOf(e)}`); }
    }
    await refresh(); setBusy(false);
    setNotice({ ok: errors.length === 0, message: `${count} NF-e(s) importada(s). Produtos novos entram com saldo zero. O filtro de data usa a emissão da NF-e.${errors.length ? ` Erros: ${errors.join(' | ')}` : ''}` });
    if (fileRef.current) fileRef.current.value = '';
  }
  async function signOut() {
    if (demo) { setDemo(false); setNotice(null); return; }
    const { error } = await supabase!.auth.signOut();
    if (error) setNotice({ ok: false, message: error.message });
  }

  const feedback = notice && <div role={notice.ok ? 'status' : 'alert'} aria-live="polite" className={`rounded-xl border px-5 py-4 text-base font-semibold ${notice.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-950' : 'border-red-400 bg-red-50 text-red-900'}`}>{notice.message}</div>;
  if (authLoading && !demo) return <main className="flex min-h-screen items-center justify-center bg-background p-8 text-lg font-semibold text-foreground">Carregando sua sessão…</main>;
  if (!demo && !user) return <main className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground"><section className="w-full max-w-md space-y-6 rounded-3xl border border-border bg-card p-8 shadow-sm"><div><div className="mb-5 inline-flex rounded-xl bg-slate-900 px-4 py-3 text-xl font-black text-white">E<span className="text-sky-400">.</span></div><p className="text-sm font-bold uppercase tracking-widest text-primary">Operação sem erro</p><h1 className="mt-2 text-3xl font-bold">Sua bancada digital.</h1><p className="mt-3 text-muted-foreground">Entre para separar, conferir e expedir com segurança.</p></div>{feedback}<form className="space-y-4" onSubmit={authenticate}>{signup && <label className="block space-y-2 text-sm font-semibold">Nome<Input name="name" required autoComplete="name" /></label>}<label className="block space-y-2 text-sm font-semibold">E-mail<Input name="email" type="email" required autoComplete="email" /></label><label className="block space-y-2 text-sm font-semibold">Senha<Input name="password" type="password" minLength={8} required autoComplete={signup ? 'new-password' : 'current-password'} /></label><Button disabled={busy || !supabase} type="submit" className="w-full">{busy ? 'Aguarde…' : signup ? 'Criar conta' : 'Entrar na operação'}</Button></form><Button variant="secondary" className="w-full" onClick={() => setSignup(!signup)}>{signup ? 'Já tenho conta' : 'Criar conta de conferente'}</Button><button className="min-h-12 w-full text-sm font-semibold text-primary underline" onClick={() => { setDemo(true); setNotice(null); }}>Experimentar com pedidos de exemplo</button></section></main>;

  const dayOrders = store.orders.filter(o => !date || o.order_date === date);
  const filtered = dayOrders.filter(o => {
    const done = ['checked', 'shipped'].includes(o.status);
    return (tab === 'done' ? done : !done) && (!status || o.status === status) && (!channel || o.channel === channel) && (!carrier || o.carrier === carrier) && [o.number, o.invoice_number, o.invoice_key, o.customer_name, o.tracking_code].some(v => (v || '').toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')));
  });

  return <div className="min-h-screen bg-background text-foreground">
    {demo && <div className="bg-amber-100 px-4 py-2 text-center text-sm font-medium text-amber-950">DEMONSTRAÇÃO LOCAL • dados apenas neste navegador • sem Bling, envio ou estoque real <button className="ml-3 min-h-8 font-bold underline disabled:opacity-50" disabled={disabled} onClick={() => { if (confirm('Apagar os dados da demonstração e restaurar os exemplos?')) { try { setStore(resetDemo()); setActiveId(null); setNotice(null); } catch (e) { setNotice({ ok: false, message: messageOf(e) }); } } }}>Restaurar exemplos</button></div>}
    <header className="border-b border-slate-800 bg-slate-950 text-white"><div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-4 px-5 py-4 lg:px-8"><div className="flex items-center gap-3"><span className="rounded-xl bg-sky-500 px-3 py-2 text-2xl font-black text-slate-950">E.</span><div><p className="text-lg font-bold">Expedição</p><p className="text-xs text-slate-300">Cada unidade. Um bipe. Sem dúvida.</p></div></div><div className="flex items-center gap-4 text-sm"><div className="hidden text-right sm:block"><p className="max-w-56 truncate font-semibold">{demo ? 'Operador demonstração' : user?.email}</p><p className="capitalize text-slate-300">{role || 'Carregando perfil'}</p></div>{supabase && <button className="min-h-12 rounded-lg px-3 text-slate-200 underline disabled:opacity-50" disabled={disabled || !!activeId} onClick={() => { void signOut(); }}>{demo ? 'Login' : 'Sair'}</button>}</div></div></header>
    <div className="mx-auto max-w-[1500px] lg:flex lg:items-start">
      <aside className="border-b border-border bg-card p-4 lg:sticky lg:top-0 lg:max-h-screen lg:w-64 lg:shrink-0 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:p-5" aria-label="Menu lateral">
        <nav className="space-y-6" aria-label="Módulos e filas de pedidos">
          <div>
            <p className="mb-3 px-3 text-xs font-bold uppercase tracking-widest text-muted-foreground">Módulos</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-1">
              {(['dashboard', 'orders', ...(manager ? ['products', 'stock'] : []), ...(role === 'admin' && !demo ? ['users'] : [])] as const).map(item => {
                const selected = section === item && (item !== 'orders' || !status);
                return <button key={item} type="button" aria-current={selected ? 'page' : undefined} disabled={!!activeId || disabled} onClick={() => {
                  setSection(item as typeof section);
                  if (item === 'orders') { setStatus(''); setTab('open'); setSearch(''); }
                }} className={`inline-flex min-h-12 items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${selected ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-muted'}`}><ModuleIcon name={item} />{item === 'dashboard' ? 'Dashboard' : item === 'orders' ? 'Expedição' : item === 'products' ? 'Produtos' : item === 'users' ? 'Usuários' : 'Estoque'}</button>;
              })}
            </div>
          </div>
          <div className="border-t border-border pt-5">
            <p className="mb-3 px-3 text-xs font-bold uppercase tracking-widest text-muted-foreground">Filas de pedidos</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-1">
              {(['awaiting', 'checking', 'checked', 'shipped', 'divergence', 'cancelled'] as const).map(nextStatus => {
                const nextTab = nextStatus === 'checked' || nextStatus === 'shipped' ? 'done' : 'open';
                const selected = section === 'orders' && status === nextStatus && tab === nextTab;
                return <button key={nextStatus} type="button" aria-current={selected ? 'page' : undefined} disabled={!!activeId || disabled} onClick={() => {
                  setSection('orders'); setStatus(nextStatus); setTab(nextTab); setSearch('');
                }} className={`inline-flex min-h-12 items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${selected ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-muted'}`}><ModuleIcon name={nextStatus} />{nextStatus === 'checked' ? 'Conferidos' : nextStatus === 'shipped' ? 'Despachados' : nextStatus === 'divergence' ? 'Divergências' : nextStatus === 'cancelled' ? 'Cancelados' : statusLabels[nextStatus]}</button>;
              })}
            </div>
            <p className="mt-4 px-3 text-xs leading-relaxed text-muted-foreground">Os atalhos mantêm os filtros de data, canal e transportadora.</p>
          </div>
        </nav>
      </aside>
      <main className="min-w-0 flex-1 space-y-6 p-5 lg:p-8">
      {feedback}
      {!loaded || !role ? <section className="rounded-2xl border border-border bg-card p-10 text-center"><h1 className="text-xl font-bold">{role ? 'Carregando a operação' : 'Aguardando perfil de acesso'}</h1><p className="mt-3 text-muted-foreground">A aplicação da migration e o perfil são necessários para usar o ambiente compartilhado.</p><Button className="mt-5" variant="secondary" onClick={() => setRefreshVersion(v => v + 1)}>Tentar carregar dados</Button></section> : active ? <section className="space-y-6" onClick={event => { if (checking && !(event.target as HTMLElement).closest('button,input,select,textarea,a')) scanRef.current?.focus(); }}>
        <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-sm font-semibold uppercase tracking-wider text-primary">Bancada de conferência</p><h1 className="mt-1 text-3xl font-bold">Pedido #{active.number} <span className="text-xl font-medium text-muted-foreground">/ NF {active.invoice_number}</span></h1><p className="mt-2 text-lg">{active.customer_name}</p><p className="text-sm text-muted-foreground">{active.channel} · {active.carrier}</p></div><div className="flex items-center gap-3"><Badge status={active.status} /><Button variant="secondary" disabled={disabled} onClick={() => { if (checking) void pause(); else { setActiveId(null); setSearch(''); } }}>{checking ? 'Pausar e voltar' : 'Voltar à Expedição'}</Button><Button variant="secondary" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); else void document.documentElement.requestFullscreen?.().catch(() => {}); }}>Tela cheia</Button></div></div>
        {active.status === 'checked' || active.status === 'shipped' ? <div className="rounded-2xl border border-emerald-300 bg-emerald-100 p-8 text-center text-emerald-950"><p className="text-4xl font-black">✓ PEDIDO CONFERIDO</p><p className="mt-3 text-lg">{active.checked_by_name} · {dateTime(active.finished_at)} · {active.duration_seconds ?? 0}s</p><p className="mt-2">Estoque baixado e movimentações registradas. A etiqueta interna permite identificar e consultar este pedido; não substitui a etiqueta da transportadora.</p><div className="mt-6 flex flex-wrap justify-center gap-3"><Button variant="secondary" disabled={disabled} onClick={() => setLabelOpen(true)}>Imprimir etiqueta interna</Button><Button onClick={() => { setLabelOpen(false); setActiveId(null); setSearch(''); }}>Próximo pedido</Button></div></div> : checking ? <form onSubmit={scan} className="rounded-2xl bg-slate-900 p-6 text-white"><div className="mb-4 flex items-center justify-between gap-4"><label htmlFor="scanner" className="text-xl font-bold">Bipe uma unidade do produto</label><span className="rounded-full bg-slate-700 px-3 py-1 text-sm">Leitor USB + Enter</span></div><Input id="scanner" ref={scanRef} value={code} onChange={e => setCode(e.target.value)} autoComplete="off" spellCheck={false} placeholder="EAN, SKU ou código alternativo" className="min-h-20 border-2 border-sky-400 font-mono text-2xl" /><div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-300">F2 focar · F4 desfazer · F8 pausar · F9 finalizar</p><p className="text-lg font-bold">{scanned} / {expected} unidades {pending > 0 && `· ${pending} na fila`}</p></div></form> : <div className="rounded-xl bg-amber-100 p-5 font-semibold text-amber-950">{active.status === 'divergence' ? 'Pedido com divergência. Consulte as ocorrências abaixo. Um gestor pode liberar a retomada pela lista de pedidos.' : active.status === 'cancelled' ? 'Pedido cancelado. A conferência permanece bloqueada.' : 'Este pedido não está bloqueado para sua conferência. Volte à lista para verificar seu estado.'}</div>}
        <div className="overflow-x-auto rounded-2xl border border-border bg-card"><table className="w-full"><thead className="bg-slate-50"><tr><th>Produto / identificação</th><th>Localização</th><th>Esperado</th><th>Bipado</th><th className="min-w-40">Progresso</th><th>Situação</th></tr></thead><tbody>{activeItems.map(item => { const product = store.products.find(p => p.id === item.product_id); return <tr key={`${item.id}-${flash}`} className={item.scanned > 0 && notice?.ok ? 'scan-success' : ''}><td><p className="text-lg font-bold">{item.description}</p><p className="mt-1 font-mono text-sm text-muted-foreground">{product?.sku} · {product?.ean || 'Sem EAN'}</p></td><td className="font-semibold">{product?.location || '—'}</td><td className="text-2xl font-bold">{item.quantity}</td><td className="text-2xl font-bold text-primary">{item.scanned}</td><td><div role="progressbar" aria-label={item.description} aria-valuemin={0} aria-valuemax={item.quantity} aria-valuenow={item.scanned} className="h-3 overflow-hidden rounded-full bg-slate-200"><div className={`h-full ${item.scanned === item.quantity ? 'bg-emerald-600' : 'bg-sky-600'}`} style={{ width: `${100 * item.scanned / item.quantity}%` }} /></div></td><td className={`font-bold ${item.scanned === item.quantity ? 'text-emerald-700' : 'text-slate-600'}`}>{item.scanned === item.quantity ? '✓ OK' : 'Pendente'}</td></tr>; })}</tbody></table></div>
        {checking && <div className="flex flex-wrap gap-3"><Button variant="secondary" disabled={disabled} onClick={() => { void run('undo', { order_id: active.id }); }}>Desfazer último bipe · F4</Button><Button variant="secondary" disabled={disabled} onClick={() => { void pause(); }}>Pausar · F8</Button><Button variant="danger" disabled={disabled} onClick={async () => { const reason = prompt('Descreva a divergência: falta, avaria ou outro motivo.'); if (reason?.trim() && await run('divergence', { order_id: active.id, reason })) setActiveId(null); }}>Reportar divergência</Button><Button className="ml-auto min-h-16 bg-emerald-700 px-8 text-lg text-white hover:bg-emerald-800" disabled={!canFinish || disabled} onClick={() => { void run('finish', { order_id: active.id }); }}>Finalizar conferência · F9</Button></div>}
        {!demo && <OrderOperations key={active.id} order={active} manager={manager} disabled={disabled} onRefresh={refresh} />}
      </section> : section === 'dashboard' ? <Dashboard
        store={store}
        date={date}
        channel={channel}
        carrier={carrier}
        manager={manager}
        disabled={disabled}
        onDateChange={setDate}
        onChannelChange={setChannel}
        onCarrierChange={setCarrier}
        onRefresh={refresh}
        onStock={() => setSection('stock')}
        onOrder={order => {
          setStatus(order.status);
          setTab(order.status === 'checked' || order.status === 'shipped' ? 'done' : 'open');
          setSearch('');
          setSection('orders');
          setActiveId(order.id);
          setCode('');
          setLabelOpen(false);
        }}
        onOrders={nextStatus => {
          setStatus(nextStatus || '');
          setTab(nextStatus === 'checked' || nextStatus === 'shipped' ? 'done' : 'open');
          setSearch('');
          setSection('orders');
        }}
      /> : section === 'orders' ? <>
        <div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-sm font-bold uppercase tracking-wider text-primary">Visão da operação</p><h1 className="mt-1 text-3xl font-bold">Expedição de pedidos</h1><p className="mt-2 text-muted-foreground">Do primeiro bipe ao pedido certo na caixa.</p></div><div className="flex gap-3"><Button variant="secondary" disabled={disabled} onClick={() => { void refresh(); }}>Atualizar</Button>{manager && <><input ref={fileRef} type="file" accept=".xml,application/xml,text/xml" multiple className="hidden" aria-label="Importar XML de NF-e" onChange={e => { void importFiles(e.target.files); }} /><Button disabled={disabled} onClick={() => fileRef.current?.click()}>+ Importar XML</Button></>}</div></div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">{[{ label: 'Total no período', value: dayOrders.length, color: 'text-slate-900' }, ...(['awaiting', 'checking', 'checked', 'divergence', 'shipped'] as Status[]).map(s => ({ label: statusLabels[s], value: dayOrders.filter(o => o.status === s).length, color: s === 'divergence' ? 'text-red-700' : s === 'checked' ? 'text-emerald-700' : 'text-primary' }))].map(card => <div key={card.label} className="rounded-2xl border border-border bg-card p-5"><p className="text-sm font-semibold text-muted-foreground">{card.label}</p><p className={`mt-2 text-4xl font-bold tabular-nums ${card.color}`}>{card.value}</p></div>)}</div>
        <section className="space-y-4 rounded-2xl border border-border bg-card p-5"><form onSubmit={e => { e.preventDefault(); const exact = store.orders.filter(o => [o.number, o.invoice_number, o.invoice_key].includes(search.trim())); if (exact.length === 1) void openOrder(exact[0]); else setNotice({ ok: false, message: exact.length > 1 ? 'Mais de um pedido corresponde ao código. Selecione o pedido na lista.' : 'Nenhum pedido com esse número ou chave. Use os filtros para pesquisar pelo cliente.' }); }}><label htmlFor="order-search" className="mb-2 block text-sm font-bold">Bipe a etiqueta/DANFE ou busque um pedido</label><div className="flex gap-3"><Input id="order-search" ref={searchRef} value={search} onChange={e => setSearch(e.target.value)} placeholder="Pedido, NF, chave de 44 dígitos, cliente ou rastreio" autoComplete="off" className="min-h-14 text-lg" /><Button type="submit" disabled={disabled}>Abrir</Button></div></form><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><label className="space-y-1 text-xs font-bold text-muted-foreground">Data de emissão<Input type="date" value={date} onChange={e => setDate(e.target.value)} /></label><label className="space-y-1 text-xs font-bold text-muted-foreground">Status<select className="w-full" value={status} onChange={e => setStatus(e.target.value)}><option value="">Todos os status</option>{Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label><label className="space-y-1 text-xs font-bold text-muted-foreground">Canal<select className="w-full" value={channel} onChange={e => setChannel(e.target.value)}><option value="">Todos os canais</option>{[...new Set(store.orders.map(o => o.channel))].map(v => <option key={v}>{v}</option>)}</select></label><label className="space-y-1 text-xs font-bold text-muted-foreground">Transportadora<select className="w-full" value={carrier} onChange={e => setCarrier(e.target.value)}><option value="">Todas as transportadoras</option>{[...new Set(store.orders.map(o => o.carrier))].map(v => <option key={v}>{v}</option>)}</select></label></div></section>
        <section className="overflow-hidden rounded-2xl border border-border bg-card"><div className="flex gap-2 border-b border-border p-3"><Button variant={tab === 'open' ? 'primary' : 'secondary'} onClick={() => { setTab('open'); setStatus(''); }}>Em aberto</Button><Button variant={tab === 'done' ? 'primary' : 'secondary'} onClick={() => { setTab('done'); setStatus(''); }}>Conferidos</Button><div className="ml-auto flex flex-wrap items-center justify-end gap-3"><span className="text-sm text-muted-foreground">{filtered.length} pedidos</span>{manager && <Button variant="secondary" disabled={disabled || !filtered.length} onClick={() => { try { exportOrders(filtered, store.order_items); setNotice({ ok: true, message: 'CSV gerado com os pedidos dos filtros e da aba atual. O arquivo contém dados de clientes; compartilhe apenas com pessoas autorizadas.' }); } catch (e) { setNotice({ ok: false, message: messageOf(e) }); } }}>Exportar CSV</Button>}</div></div><div className="overflow-x-auto"><table className="w-full"><thead className="bg-slate-50"><tr><th>Pedido / NF</th><th>Cliente / canal</th><th>Transporte</th><th>Unidades</th><th>Status / conferente</th><th>Ação</th></tr></thead><tbody>{filtered.map(order => { const its = store.order_items.filter(i => i.order_id === order.id); return <tr key={order.id}><td><p className="text-lg font-bold">#{order.number}</p><p className="text-sm text-muted-foreground">NF {order.invoice_number} · {money(order.total)}</p></td><td><p className="font-semibold">{order.customer_name}</p><p className="text-sm text-muted-foreground">{order.channel}</p></td><td><p>{order.carrier}</p><p className="font-mono text-xs text-muted-foreground">{order.tracking_code || 'Sem rastreio'}</p></td><td className="font-mono font-bold">{its.reduce((n, i) => n + i.scanned, 0)} / {its.reduce((n, i) => n + i.quantity, 0)}</td><td><Badge status={order.status} />{order.finished_at && <p className="mt-2 text-xs text-muted-foreground">{order.checked_by_name}<br />Início: {dateTime(order.started_at)}<br />Fim: {dateTime(order.finished_at)} · {order.duration_seconds}s</p>}</td><td><div className="flex gap-2"><Button variant={tab === 'done' ? 'secondary' : 'primary'} disabled={disabled || (order.status === 'checking' && order.locked_by !== operatorId)} onClick={() => { void openOrder(order); }}>{tab === 'done' || ['divergence', 'cancelled'].includes(order.status) ? 'Detalhes' : order.status === 'checking' ? 'Continuar' : 'Conferir →'}</Button>{manager && ['checking', 'divergence'].includes(order.status) && <Button variant="secondary" disabled={disabled} onClick={() => { if (confirm('Liberar este pedido? A sessão atual será encerrada e as quantidades preservadas.')) void run('unlock', { order_id: order.id }); }}>Liberar</Button>}</div></td></tr>; })}</tbody></table></div>{!filtered.length && <div className="p-12 text-center"><p className="text-xl font-bold">Nenhum pedido neste filtro</p><p className="mt-2 text-muted-foreground">Ajuste a data, pesquise outro código ou importe uma NF-e.</p></div>}</section>
      </> : section === 'users' ? (role === 'admin' && !demo && user ? <UserAdministration currentUserId={user.id} /> : null) : section === 'products' && manager ? <>
        <div><p className="text-sm font-bold uppercase tracking-wider text-primary">Catálogo operacional</p><h1 className="mt-1 text-3xl font-bold">Produtos e códigos de barras</h1><p className="mt-2 text-muted-foreground">EAN, SKU e códigos alternativos identificam a mesma unidade.</p></div>
        <form className="grid gap-4 rounded-2xl border border-border bg-card p-5 md:grid-cols-3" onSubmit={async e => { e.preventDefault(); const form = e.currentTarget; const data = new FormData(form); if (await run('product', { sku: String(data.get('sku')).trim(), description: String(data.get('description')).trim(), ean: String(data.get('ean')).trim(), location: String(data.get('location')).trim(), min_stock: Number(data.get('min_stock')), initial_stock: Number(data.get('initial_stock')), barcodes: String(data.get('barcodes')).split(',').map(v => v.trim()).filter(Boolean) })) form.reset(); }}>
          <label className="space-y-2 text-sm font-semibold">SKU<Input name="sku" required maxLength={100} placeholder="LAPIS-HB" /></label><label className="space-y-2 text-sm font-semibold md:col-span-2">Descrição<Input name="description" required maxLength={300} /></label><label className="space-y-2 text-sm font-semibold">EAN principal<Input name="ean" maxLength={100} /></label><label className="space-y-2 text-sm font-semibold">Códigos adicionais, separados por vírgula<Input name="barcodes" /></label><label className="space-y-2 text-sm font-semibold">Localização<Input name="location" placeholder="Rua / prateleira / posição" /></label><label className="space-y-2 text-sm font-semibold">Estoque inicial<Input name="initial_stock" type="number" min="0" step="1" defaultValue="0" required /></label><label className="space-y-2 text-sm font-semibold">Estoque mínimo<Input name="min_stock" type="number" min="0" step="1" defaultValue="0" required /></label><Button type="submit" disabled={disabled} className="self-end">Cadastrar produto</Button>
        </form><div className="overflow-x-auto rounded-2xl border border-border bg-card"><table className="w-full"><thead className="bg-slate-50"><tr><th>Produto</th><th>Códigos aceitos</th><th>Localização</th><th>Saldo / mínimo</th></tr></thead><tbody>{store.products.map(p => <tr key={p.id}><td><p className="font-bold">{p.description}</p><p className="font-mono text-sm text-muted-foreground">{p.sku} · {p.unit}</p></td><td className="max-w-xs break-all font-mono text-sm">{store.product_barcodes.filter(b => b.product_id === p.id).map(b => b.code).join(', ') || 'Apenas SKU'}</td><td>{p.location || 'Não definida'}</td><td className={`text-xl font-bold ${p.stock < p.min_stock ? 'text-red-700' : 'text-foreground'}`}>{p.stock} <span className="text-sm font-normal text-muted-foreground">/ {p.min_stock}</span>{p.stock < p.min_stock && <p className="text-xs">Abaixo do mínimo</p>}</td></tr>)}</tbody></table></div>
      </> : manager ? <>
        <div><p className="text-sm font-bold uppercase tracking-wider text-primary">Rastreabilidade de saldo</p><h1 className="mt-1 text-3xl font-bold">Estoque e movimentações</h1><p className="mt-2 text-muted-foreground">Nesta etapa, o saldo pertence ao WMS e estoque negativo é bloqueado. Nenhuma baixa é enviada ao Bling.</p></div>
        <form className="grid gap-4 rounded-2xl border border-border bg-card p-5 md:grid-cols-4" onSubmit={async e => { e.preventDefault(); const form = e.currentTarget; const data = new FormData(form); if (await run('stock', { product_id: String(data.get('product_id')), delta: Number(data.get('delta')), reason: String(data.get('reason')).trim() })) form.reset(); }}><label className="space-y-2 text-sm font-semibold">Produto<select name="product_id" required className="w-full"><option value="">Selecione</option>{store.products.map(p => <option key={p.id} value={p.id}>{p.sku} · saldo {p.stock}</option>)}</select></label><label className="space-y-2 text-sm font-semibold">Variação (+ entrada / − saída)<Input name="delta" type="number" step="1" required placeholder="Ex.: 10 ou -2" /></label><label className="space-y-2 text-sm font-semibold">Motivo obrigatório<Input name="reason" required maxLength={500} placeholder="Recebimento, inventário…" /></label><Button type="submit" className="self-end" disabled={disabled}>Registrar ajuste</Button></form>
        <div className="overflow-x-auto rounded-2xl border border-border bg-card"><table className="w-full"><thead className="bg-slate-50"><tr><th>Data • São Paulo</th><th>Produto</th><th>Tipo / motivo</th><th>Quantidade</th><th>Saldo anterior → posterior</th></tr></thead><tbody>{store.stock_movements.map(m => <tr key={m.id}><td className="whitespace-nowrap text-sm">{dateTime(m.created_at)}</td><td className="font-semibold">{store.products.find(p => p.id === m.product_id)?.sku}</td><td><p>{m.kind === 'saida_pedido' ? 'Saída por pedido' : m.kind === 'entrada' ? 'Entrada' : 'Ajuste'}</p><p className="text-sm text-muted-foreground">{m.reason}</p></td><td className={`text-xl font-bold ${m.quantity > 0 ? 'text-emerald-700' : 'text-red-700'}`}>{m.quantity > 0 ? '+' : ''}{m.quantity}</td><td className="font-mono">{m.balance_before} → {m.balance_after}</td></tr>)}</tbody></table><p className="p-4 text-sm text-muted-foreground">Últimas 200 movimentações no ambiente compartilhado.</p></div>
      </> : null}
      <footer className="py-4 text-center text-xs text-muted-foreground">WMS • Datas em America/Sao_Paulo · {demo ? 'Ambiente de demonstração, sem garantia multiusuário' : 'Operação Supabase com bloqueio e validação no servidor'}</footer>
      {labelOpen && active && ['checked', 'shipped'].includes(active.status) && <OrderLabel order={active} items={activeItems} demo={demo} onClose={closeLabel} />}
      </main>
    </div>
  </div>;
}
