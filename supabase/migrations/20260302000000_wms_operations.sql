-- Complemento da migration 20260301000000_wms_core.sql.
-- Código versionado: não comprova execução nem estado aplicado do banco.
begin;

-- O despacho apenas registra a entrega física declarada pelo gestor.
-- Não faz uma segunda baixa, não compra frete e não envia dados ao ERP.
create function public.wms_dispatch(p_order_id uuid, p_carrier text, p_tracking_code text default '')
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_order public.orders%rowtype;
  v_carrier text := btrim(coalesce(p_carrier, ''));
  v_tracking text := btrim(coalesce(p_tracking_code, ''));
begin
  if auth.uid() is null or coalesce(public.wms_role(), '') not in ('admin', 'supervisor') then
    raise exception 'Despacho restrito a supervisor ou administrador.';
  end if;
  if length(v_carrier) not between 1 and 200 or length(v_tracking) > 200 then
    raise exception 'Informe a transportadora com até 200 caracteres e um rastreio de até 200 caracteres.';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if v_order.status = 'shipped' then
    if v_order.carrier = v_carrier and v_order.tracking_code = v_tracking then
      return jsonb_build_object('ok', true, 'message', 'Este despacho já estava registrado. Nenhuma nova baixa foi realizada.');
    end if;
    raise exception 'Pedido já despachado. Os dados existentes não foram sobrescritos.';
  end if;
  if v_order.status <> 'checked' then
    raise exception 'Somente pedidos conferidos podem ser despachados.';
  end if;
  if not exists(select 1 from public.order_items where order_id = v_order.id)
    or exists(select 1 from public.order_items where order_id = v_order.id and scanned <> quantity) then
    raise exception 'O pedido não possui uma conferência completa.';
  end if;
  update public.orders
    set status = 'shipped', carrier = v_carrier, tracking_code = v_tracking, updated_at = now()
    where id = v_order.id;
  return jsonb_build_object('ok', true, 'message', 'Despacho manual registrado. Estoque preservado; nenhum envio foi feito ao Bling.');
end; $$;

-- Contas continuam sendo criadas exclusivamente pelo Supabase Auth.
-- Esta função altera somente o perfil de acesso de uma conta existente.
create function public.wms_set_role(p_user_id uuid, p_role text, p_expected_role text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_profile public.profiles%rowtype;
begin
  if auth.uid() is null or public.wms_role() is distinct from 'admin' then
    raise exception 'Administração de perfis restrita a administradores.';
  end if;
  if p_role is null or p_role not in ('admin', 'supervisor', 'conferente') then
    raise exception 'Perfil de acesso inválido.';
  end if;
  -- Serializa alterações de privilégios e revalida o administrador após a espera.
  lock table public.profiles in share row exclusive mode;
  if public.wms_role() is distinct from 'admin' then
    raise exception 'Seu acesso administrativo foi alterado. Entre novamente.';
  end if;
  select * into v_profile from public.profiles where id = p_user_id for update;
  if not found then raise exception 'Perfil não encontrado.'; end if;
  if v_profile.role is distinct from p_expected_role then
    raise exception 'Este perfil foi alterado por outra operação. Atualize a lista antes de salvar.';
  end if;
  if v_profile.role = p_role then
    return jsonb_build_object('ok', true, 'message', 'O perfil já possui esse acesso.');
  end if;
  if p_user_id = auth.uid() then
    raise exception 'Não é permitido alterar seu próprio perfil de acesso.';
  end if;
  if v_profile.role = 'admin' and p_role <> 'admin'
    and (select count(*) from public.profiles where role = 'admin') <= 1 then
    raise exception 'Mantenha ao menos um administrador.';
  end if;
  update public.profiles set role = p_role where id = p_user_id;
  return jsonb_build_object('ok', true, 'message', 'Perfil de acesso atualizado. As permissões do servidor já estão em vigor.');
end; $$;

revoke all on function public.wms_dispatch(uuid, text, text) from public, anon, authenticated;
revoke all on function public.wms_set_role(uuid, text, text) from public, anon, authenticated;
grant execute on function public.wms_dispatch(uuid, text, text) to authenticated;
grant execute on function public.wms_set_role(uuid, text, text) to authenticated;

commit;
