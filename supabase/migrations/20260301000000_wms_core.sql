-- Estrutura proposta para um projeto Supabase novo. Este arquivo não comprova aplicação.
create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null default 'conferente' check (role in ('admin','supervisor','conferente')),
  created_at timestamptz not null default now()
);
create function public.wms_new_user() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles(id,full_name) values(new.id,coalesce(new.raw_user_meta_data->>'full_name','')) on conflict(id) do nothing;
  return new;
end; $$;
create trigger wms_auth_user after insert on auth.users for each row execute function public.wms_new_user();
insert into public.profiles(id,full_name) select id,coalesce(raw_user_meta_data->>'full_name','') from auth.users on conflict(id) do nothing;

create function public.wms_role() returns text language sql stable security definer set search_path = public, pg_temp as $$
  select role from public.profiles where id=auth.uid();
$$;

create table public.products (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique check(length(btrim(sku)) between 1 and 100),
  description text not null check(length(btrim(description)) between 1 and 300),
  ean text,
  unit text not null default 'UN',
  location text not null default '',
  stock integer not null default 0 check(stock>=0),
  min_stock integer not null default 0 check(min_stock>=0),
  created_at timestamptz not null default now()
);
create table public.product_barcodes (
  code text primary key check(length(btrim(code)) between 1 and 100),
  product_id uuid not null references public.products(id) on delete cascade
);
create index product_barcodes_product on public.product_barcodes(product_id);
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  bling_id text unique,
  number text not null,
  invoice_number text not null default '',
  invoice_series text not null default '',
  invoice_key text unique check(invoice_key is null or invoice_key ~ '^[0-9]{44}$'),
  order_date date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  channel text not null default '',
  customer_name text not null,
  customer_document text not null default '',
  customer_email text not null default '',
  customer_phone text not null default '',
  customer_address jsonb not null default '{}'::jsonb,
  carrier text not null default '',
  tracking_code text not null default '',
  total numeric(14,2) not null default 0 check(total>=0),
  observations text not null default '',
  status text not null default 'awaiting' check(status in ('awaiting','checking','checked','shipped','divergence','cancelled')),
  locked_by uuid references public.profiles(id),
  started_at timestamptz,
  finished_at timestamptz,
  checked_by uuid references public.profiles(id),
  checked_by_name text,
  duration_seconds integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status='checking') = (locked_by is not null))
);
create index orders_date_status on public.orders(order_date,status);
create index orders_number on public.orders(number);
create index orders_invoice_number on public.orders(invoice_number);
create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id),
  description text not null,
  quantity integer not null check(quantity>0 and quantity<=100000),
  scanned integer not null default 0 check(scanned>=0 and scanned<=quantity),
  unique(order_id,product_id)
);
create table public.conference_sessions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  user_id uuid not null references public.profiles(id),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  outcome text check(outcome in ('paused','completed','divergence','released'))
);
create unique index conference_one_active on public.conference_sessions(order_id) where ended_at is null;
create table public.scan_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  session_id uuid not null references public.conference_sessions(id),
  user_id uuid not null references public.profiles(id),
  item_id uuid references public.order_items(id) on delete set null,
  code text not null,
  result text not null check(result in ('success','unknown','not_in_order','exceeded','undo')),
  undone_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
create index scan_events_order_time on public.scan_events(order_id,created_at desc);
create table public.divergences (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  user_id uuid not null references public.profiles(id),
  reason text not null check(length(btrim(reason)) between 1 and 2000),
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id),
  order_id uuid references public.orders(id),
  user_id uuid references public.profiles(id),
  kind text not null check(kind in ('entrada','saida_pedido','ajuste','devolucao','estorno')),
  quantity integer not null check(quantity<>0),
  balance_before integer not null,
  balance_after integer not null check(balance_after>=0),
  reason text not null,
  created_at timestamptz not null default now(),
  check(balance_after=balance_before+quantity)
);
create unique index stock_one_shipment on public.stock_movements(order_id,product_id) where kind='saida_pedido';
create index stock_movements_product_time on public.stock_movements(product_id,created_at desc);

-- Única porta de escrita da aplicação: permissões, locks e validações no servidor.
create function public.wms_command(p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_role text := public.wms_role();
  v_order public.orders%rowtype;
  v_product public.products%rowtype;
  v_item public.order_items%rowtype;
  v_event public.scan_events%rowtype;
  v_session uuid;
  v_order_id uuid;
  v_product_id uuid;
  v_json jsonb;
  v_code text;
  v_sku text;
  v_reason text;
  v_result text;
  v_message text;
  v_delta integer;
  v_initial integer;
  v_count integer;
begin
  if v_user is null or v_role is null then raise exception 'Autenticação e perfil são obrigatórios.'; end if;
  if p_action not in ('product','stock','import','start','scan','undo','pause','divergence','finish','unlock') then raise exception 'Operação desconhecida.'; end if;
  if p_action in ('product','stock','import','unlock') and v_role not in ('admin','supervisor') then raise exception 'Operação restrita a supervisor ou administrador.'; end if;

  -- Serializa alterações de identificadores para evitar colisões SKU x código alternativo.
  if p_action in ('product','import') then perform pg_advisory_xact_lock(810041); end if;
  if p_action='product' then
    v_sku := btrim(p_payload->>'sku');
    if exists(select 1 from public.product_barcodes where code=v_sku) then raise exception 'SKU já utilizado como código de barras.'; end if;
    v_initial := coalesce((p_payload->>'initial_stock')::integer,0);
    if v_initial<0 then raise exception 'Saldo inicial não pode ser negativo.'; end if;
    insert into public.products(sku,description,ean,location,min_stock,stock)
      values(v_sku,btrim(p_payload->>'description'),nullif(btrim(p_payload->>'ean'),''),coalesce(p_payload->>'location',''),coalesce((p_payload->>'min_stock')::integer,0),v_initial)
      returning * into v_product;
    for v_code in select btrim(value) from jsonb_array_elements_text(coalesce(p_payload->'barcodes','[]'::jsonb) || jsonb_build_array(coalesce(v_product.ean,''))) loop
      if v_code='' then continue; end if;
      if exists(select 1 from public.products where sku=v_code and id<>v_product.id) or exists(select 1 from public.product_barcodes where code=v_code and product_id<>v_product.id) then raise exception 'Código % pertence a outro produto.',v_code; end if;
      insert into public.product_barcodes(code,product_id) values(v_code,v_product.id) on conflict(code) do nothing;
    end loop;
    if v_initial<>0 then insert into public.stock_movements(product_id,user_id,kind,quantity,balance_before,balance_after,reason) values(v_product.id,v_user,'entrada',v_initial,0,v_initial,'Cadastro inicial'); end if;
    return jsonb_build_object('ok',true,'message','Produto cadastrado.');
  end if;

  if p_action='stock' then
    v_delta := (p_payload->>'delta')::integer; v_reason := btrim(p_payload->>'reason');
    if v_delta is null or v_delta=0 or coalesce(v_reason,'')='' then raise exception 'Informe variação diferente de zero e motivo.'; end if;
    select * into v_product from public.products where id=(p_payload->>'product_id')::uuid for update;
    if not found then raise exception 'Produto não encontrado.'; end if;
    if v_product.stock+v_delta<0 then raise exception 'Estoque negativo bloqueado.'; end if;
    update public.products set stock=stock+v_delta where id=v_product.id;
    insert into public.stock_movements(product_id,user_id,kind,quantity,balance_before,balance_after,reason) values(v_product.id,v_user,'ajuste',v_delta,v_product.stock,v_product.stock+v_delta,v_reason);
    return jsonb_build_object('ok',true,'message','Ajuste registrado com movimentação.');
  end if;

  if p_action='import' then
    if coalesce(p_payload->>'invoice_key','') !~ '^[0-9]{44}$' then raise exception 'Chave de NF-e inválida.'; end if;
    if jsonb_typeof(p_payload->'items') is distinct from 'array' then raise exception 'Itens inválidos.'; end if;
    if jsonb_array_length(p_payload->'items') not between 1 and 1000 then raise exception 'Quantidade de itens inválida.'; end if;
    if coalesce(btrim(p_payload->>'number'),'')='' or coalesce(btrim(p_payload->>'customer_name'),'')='' then raise exception 'Número e destinatário obrigatórios.'; end if;
    select * into v_order from public.orders where invoice_key=p_payload->>'invoice_key' for update;
    if found then
      if v_order.status<>'awaiting' or exists(select 1 from public.order_items where order_id=v_order.id and scanned>0) then raise exception 'NF já importada com conferência iniciada. Pedido não sobrescrito.'; end if;
      v_order_id := v_order.id;
      delete from public.order_items where order_id=v_order_id;
    else
      insert into public.orders(number,invoice_key,customer_name) values(p_payload->>'number',p_payload->>'invoice_key',p_payload->>'customer_name') returning id into v_order_id;
    end if;
    update public.orders set number=p_payload->>'number',invoice_number=coalesce(p_payload->>'invoice_number',''),invoice_series=coalesce(p_payload->>'invoice_series',''),order_date=(p_payload->>'order_date')::date,
      channel='XML NF-e',customer_name=p_payload->>'customer_name',customer_document=coalesce(p_payload->>'customer_document',''),customer_email=coalesce(p_payload->>'customer_email',''),customer_phone=coalesce(p_payload->>'customer_phone',''),
      customer_address=coalesce(p_payload->'customer_address','{}'::jsonb),carrier=coalesce(p_payload->>'carrier',''),total=coalesce((p_payload->>'total')::numeric,0),observations=coalesce(p_payload->>'observations',''),updated_at=now() where id=v_order_id;
    for v_json in select value from jsonb_array_elements(p_payload->'items') loop
      v_sku := btrim(v_json->>'sku'); v_code := btrim(coalesce(v_json->>'ean',''));
      select * into v_product from public.products where sku=v_sku;
      if not found then
        if exists(select 1 from public.product_barcodes where code=v_sku) then raise exception 'SKU % já é código de outro produto.',v_sku; end if;
        insert into public.products(sku,description,ean,unit) values(v_sku,v_json->>'description',nullif(v_code,''),coalesce(nullif(v_json->>'unit',''),'UN')) returning * into v_product;
      end if;
      if v_code<>'' then
        if exists(select 1 from public.products where sku=v_code and id<>v_product.id) or exists(select 1 from public.product_barcodes where code=v_code and product_id<>v_product.id) then raise exception 'Código % pertence a outro produto.',v_code; end if;
        insert into public.product_barcodes(code,product_id) values(v_code,v_product.id) on conflict(code) do nothing;
      end if;
      if (v_json->>'quantity')::numeric<>trunc((v_json->>'quantity')::numeric) then raise exception 'Conferência aceita apenas unidades inteiras.'; end if;
      insert into public.order_items(order_id,product_id,description,quantity) values(v_order_id,v_product.id,v_json->>'description',(v_json->>'quantity')::integer);
    end loop;
    return jsonb_build_object('ok',true,'message','NF-e importada. Produtos novos começam com saldo zero.');
  end if;

  select * into v_order from public.orders where id=(p_payload->>'order_id')::uuid for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  select id into v_session from public.conference_sessions where order_id=v_order.id and ended_at is null;
  if p_action='start' then
    if v_order.status='checking' and v_order.locked_by<>v_user then raise exception 'Pedido já está em conferência por outro usuário.'; end if;
    if v_order.status not in ('awaiting','checking') then raise exception 'Pedido indisponível para conferência.'; end if;
    update public.orders set status='checking',locked_by=v_user,started_at=coalesce(started_at,now()),updated_at=now() where id=v_order.id;
    if v_session is null then insert into public.conference_sessions(order_id,user_id) values(v_order.id,v_user); end if;
    return jsonb_build_object('ok',true,'message','Pedido reservado. Bipe uma unidade por vez.');
  end if;
  if p_action='unlock' then
    if v_order.status not in ('checking','divergence') then raise exception 'Pedido não precisa de liberação.'; end if;
    update public.conference_sessions set ended_at=now(),outcome='released' where id=v_session;
    update public.divergences set resolved_by=v_user,resolved_at=now() where order_id=v_order.id and resolved_at is null;
    update public.orders set status='awaiting',locked_by=null,updated_at=now() where id=v_order.id;
    return jsonb_build_object('ok',true,'message','Pedido liberado; quantidades preservadas.');
  end if;
  if v_order.status<>'checking' or v_order.locked_by is distinct from v_user or v_session is null then raise exception 'Pedido não está reservado para sua conferência.'; end if;

  if p_action='scan' then
    v_code := btrim(p_payload->>'code');
    if coalesce(v_code,'')='' or length(v_code)>100 then raise exception 'Código vazio ou muito longo.'; end if;
    select count(*),min(p.id::text)::uuid into v_count,v_product_id from public.products p where p.sku=v_code or exists(select 1 from public.product_barcodes b where b.product_id=p.id and b.code=v_code);
    if v_count>1 then raise exception 'Código ambíguo no cadastro; solicite correção ao supervisor.'; end if;
    select * into v_item from public.order_items where order_id=v_order.id and product_id=v_product_id;
    if v_count=0 then v_result:='unknown'; v_message:='CÓDIGO NÃO CADASTRADO';
    elsif v_item.id is null then v_result:='not_in_order'; v_message:='ITEM NÃO PERTENCE A ESTE PEDIDO';
    elsif v_item.scanned>=v_item.quantity then v_result:='exceeded'; v_message:='QUANTIDADE EXCEDIDA';
    else
      v_result:='success'; v_message:='+1 • ' || v_item.description;
      update public.order_items set scanned=scanned+1 where id=v_item.id;
    end if;
    insert into public.scan_events(order_id,session_id,user_id,item_id,code,result) values(v_order.id,v_session,v_user,v_item.id,v_code,v_result);
    return jsonb_build_object('ok',v_result='success','message',v_message);
  end if;

  if p_action='undo' then
    select * into v_event from public.scan_events where session_id=v_session and result='success' and undone_at is null order by created_at desc,id desc limit 1 for update;
    if not found then raise exception 'Não há bipe desta sessão para desfazer.'; end if;
    update public.order_items set scanned=scanned-1 where id=v_event.item_id;
    update public.scan_events set undone_at=clock_timestamp() where id=v_event.id;
    insert into public.scan_events(order_id,session_id,user_id,item_id,code,result) values(v_order.id,v_session,v_user,v_event.item_id,v_event.code,'undo');
    return jsonb_build_object('ok',true,'message','Último bipe desta sessão desfeito.');
  end if;

  if p_action in ('pause','divergence') then
    if p_action='divergence' then
      v_reason:=btrim(p_payload->>'reason');
      if coalesce(v_reason,'')='' then raise exception 'Descreva a divergência.'; end if;
      insert into public.divergences(order_id,user_id,reason) values(v_order.id,v_user,v_reason);
    end if;
    update public.conference_sessions set ended_at=now(),outcome=case when p_action='pause' then 'paused' else 'divergence' end where id=v_session;
    update public.orders set status=case when p_action='pause' then 'awaiting' else 'divergence' end,locked_by=null,updated_at=now() where id=v_order.id;
    return jsonb_build_object('ok',true,'message',case when p_action='pause' then 'Conferência pausada; quantidades preservadas.' else 'Divergência registrada.' end);
  end if;

  if p_action='finish' then
    if not exists(select 1 from public.order_items where order_id=v_order.id) or exists(select 1 from public.order_items where order_id=v_order.id and scanned<>quantity) then raise exception 'Bipe todas as unidades antes de finalizar.'; end if;
    -- Ordem determinística de locks evita deadlock entre pedidos com produtos iguais.
    for v_item in select * from public.order_items where order_id=v_order.id order by product_id loop
      select * into v_product from public.products where id=v_item.product_id for update;
      if v_product.stock<v_item.quantity then raise exception 'Estoque insuficiente para %. Registre uma entrada antes de finalizar.',v_product.sku; end if;
      update public.products set stock=stock-v_item.quantity where id=v_product.id;
      insert into public.stock_movements(product_id,order_id,user_id,kind,quantity,balance_before,balance_after,reason)
        values(v_product.id,v_order.id,v_user,'saida_pedido',-v_item.quantity,v_product.stock,v_product.stock-v_item.quantity,'Conferência do pedido '||v_order.number);
    end loop;
    update public.conference_sessions set ended_at=now(),outcome='completed' where id=v_session;
    update public.orders set status='checked',locked_by=null,finished_at=now(),checked_by=v_user,
      checked_by_name=(select coalesce(nullif(full_name,''),'Conferente') from public.profiles where id=v_user),
      duration_seconds=(select coalesce(sum(extract(epoch from ended_at-started_at)),0)::integer from public.conference_sessions where order_id=v_order.id),updated_at=now() where id=v_order.id;
    return jsonb_build_object('ok',true,'message','PEDIDO CONFERIDO • estoque atualizado');
  end if;
  raise exception 'Operação não implementada.';
end; $$;

-- RLS em todas as tabelas. Sem INSERT/UPDATE/DELETE diretos para clientes.
do $$
declare t text;
begin
  foreach t in array array['profiles','products','product_barcodes','orders','order_items','conference_sessions','scan_events','divergences','stock_movements'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
  end loop;
  foreach t in array array['products','product_barcodes','orders','order_items'] loop
    execute format('create policy wms_read on public.%I for select to authenticated using ((select public.wms_role()) is not null)',t);
  end loop;
  foreach t in array array['conference_sessions','scan_events','divergences'] loop
    execute format('create policy wms_read on public.%I for select to authenticated using (user_id=(select auth.uid()) or (select public.wms_role()) in (''admin'',''supervisor''))',t);
  end loop;
end; $$;
create policy wms_profile_read on public.profiles for select to authenticated using(id=(select auth.uid()) or (select public.wms_role()) in ('admin','supervisor'));
create policy wms_stock_read on public.stock_movements for select to authenticated using((select public.wms_role()) in ('admin','supervisor'));
revoke all on function public.wms_new_user() from public,anon,authenticated;
revoke all on function public.wms_role() from public,anon,authenticated;
revoke all on function public.wms_command(text,jsonb) from public,anon,authenticated;
grant execute on function public.wms_role() to authenticated;
grant execute on function public.wms_command(text,jsonb) to authenticated;

-- Publica apenas tabelas operacionais; não publica informações de Auth.
do $$
declare t text;
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') then
    foreach t in array array['orders','order_items','products'] loop
      if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
        execute format('alter publication supabase_realtime add table public.%I',t);
      end if;
    end loop;
  end if;
end; $$;
