import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/api';
import { dateTime, type Role } from '@/lib/model';

interface Profile { id: string; full_name: string; role: Role; created_at: string }
const labels: Record<Role, string> = { admin: 'Administrador', supervisor: 'Supervisor', conferente: 'Conferente' };
const pageSize = 25;
const messageOf = (error: unknown) => error && typeof error === 'object' && 'message' in error
  ? String(error.message) : 'Não foi possível concluir a operação.';

export function UserAdministration({ currentUserId }: { currentUserId: string }) {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [page, setPage] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const savingRef = useRef(false);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    let live = true;
    setLoading(true); setError(''); setProfiles([]); setHasNext(false);
    async function load() {
      if (!supabase) throw new Error('Supabase não configurado.');
      const access = await supabase.rpc('wms_role');
      if (access.error) throw access.error;
      if (access.data !== 'admin') throw new Error('Acesso administrativo necessário. Entre novamente se seu perfil foi alterado.');
      const { data, error: queryError } = await supabase.from('profiles')
        .select('id,full_name,role,created_at').order('created_at').order('id')
        .range(page * pageSize, page * pageSize + pageSize);
      if (queryError) throw queryError;
      if (live) {
        setProfiles((data || []).slice(0, pageSize) as Profile[]);
        setHasNext((data || []).length > pageSize);
      }
    }
    void load().catch(cause => { if (live) setError(messageOf(cause)); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [page, revision]);

  async function save(event: FormEvent<HTMLFormElement>, profile: Profile) {
    event.preventDefault();
    if (!supabase || savingRef.current || loading || profile.id === currentUserId) return;
    const nextRole = String(new FormData(event.currentTarget).get('role')) as Role;
    if (nextRole === profile.role) { setNotice({ ok: true, message: 'Nenhuma alteração de acesso selecionada.' }); return; }
    if (!window.confirm(`Alterar o acesso de ${profile.full_name || profile.id} para ${labels[nextRole]}?`)) return;
    savingRef.current = true; setSaving(profile.id); setNotice(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('wms_set_role', {
        p_user_id: profile.id, p_role: nextRole, p_expected_role: profile.role,
      });
      if (rpcError) throw rpcError;
      if (!data?.ok) throw new Error(data?.message || 'Alteração não confirmada.');
      setNotice({ ok: true, message: String(data.message) });
      setRevision(value => value + 1);
    } catch (cause) {
      setNotice({ ok: false, message: `${messageOf(cause)} Atualize a lista antes de repetir a alteração.` });
    } finally { savingRef.current = false; setSaving(null); }
  }

  return <section className="space-y-6 text-foreground" aria-labelledby="users-title" aria-busy={loading || !!saving}>
    <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-sm font-bold uppercase tracking-wider text-primary">Administração</p><h1 id="users-title" className="mt-1 text-3xl font-bold">Perfis de acesso</h1><p className="mt-2 max-w-3xl text-muted-foreground">Gerencie contas já cadastradas. Novos usuários entram como conferentes pelo cadastro da aplicação. Senhas e sessões continuam sob responsabilidade do Supabase Auth.</p></div><Button variant="secondary" disabled={loading || !!saving} onClick={() => setRevision(value => value + 1)}>Atualizar perfis</Button></div>
    <div className="grid gap-3 md:grid-cols-3">{([
      ['Conferente', 'Reserva pedidos, realiza leituras, pausa e registra divergências.'],
      ['Supervisor', 'Também cadastra produtos, ajusta estoque, importa notas, libera pedidos e registra despacho.'],
      ['Administrador', 'Possui os acessos do supervisor e pode alterar os perfis de outras contas.'],
    ] as const).map(([title, description]) => <article key={title} className="rounded-2xl border border-border bg-card p-5"><h2 className="text-lg font-bold">{title}</h2><p className="mt-2 text-sm text-muted-foreground">{description}</p></article>)}</div>
    {notice && <p role={notice.ok ? 'status' : 'alert'} className={`rounded-xl border p-4 font-semibold ${notice.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-950' : 'border-red-300 bg-red-50 text-red-950'}`}>{notice.message}</p>}
    {error && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-5 text-red-950">{error}</p>}
    <section className="overflow-hidden rounded-2xl border border-border bg-card">
      {loading ? <p role="status" className="p-10 text-center font-semibold text-muted-foreground">Carregando perfis…</p> : !error && <>
        <div className="overflow-x-auto"><table className="w-full"><thead className="bg-slate-50"><tr><th scope="col">Nome / identificador</th><th scope="col">Cadastro</th><th scope="col">Perfil de acesso</th></tr></thead><tbody>{profiles.map(profile => <tr key={profile.id}><td><p className="font-bold">{profile.full_name || 'Nome não informado'}{profile.id === currentUserId && <span className="ml-2 rounded-full bg-sky-100 px-2 py-1 text-xs text-sky-950">Você</span>}</p><p className="mt-1 break-all font-mono text-xs text-muted-foreground">{profile.id}</p></td><td className="whitespace-nowrap text-sm">{dateTime(profile.created_at)}</td><td><form key={`${profile.id}-${profile.role}`} onSubmit={event => { void save(event, profile); }} className="flex flex-wrap items-center gap-3"><select name="role" defaultValue={profile.role} aria-label={`Perfil de ${profile.full_name || profile.id}`} className="min-h-12 rounded-xl border border-border bg-background px-3 text-foreground" disabled={!!saving || profile.id === currentUserId}>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><Button type="submit" variant="secondary" disabled={!!saving || profile.id === currentUserId}>{saving === profile.id ? 'Salvando…' : 'Salvar acesso'}</Button></form></td></tr>)}</tbody></table></div>
        {!profiles.length && <p className="p-10 text-center text-muted-foreground">Nenhum perfil nesta página.</p>}
      </>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border p-4"><p className="text-sm text-muted-foreground">Página {page + 1} · até {pageSize} perfis por página</p><div className="flex gap-2"><Button variant="secondary" disabled={loading || !!saving || page === 0} onClick={() => setPage(value => value - 1)}>Anterior</Button><Button variant="secondary" disabled={loading || !!saving || !!error || !hasNext} onClick={() => setPage(value => value + 1)}>Próxima</Button></div></div>
    </section>
    <p className="rounded-xl bg-amber-50 p-5 text-sm leading-relaxed text-amber-950">Seu próprio acesso não pode ser alterado nesta tela. A mudança é validada no servidor e não encerra sessões existentes. A pessoa deve sair e entrar novamente para atualizar os menus. Esta tela não exclui, bloqueia ou convida contas, nem mantém um histórico de alterações de perfil.</p>
  </section>;
}
