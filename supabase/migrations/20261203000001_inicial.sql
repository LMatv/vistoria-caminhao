-- Vistoria Amazonas — banco inicial (rotas, entregas, GPS e logins).
-- Rodar com: npx supabase db push   (ver COMO-USAR.md)
-- A vistoria continua no celular; aqui ficam motoristas, caminhões, rotas, entregas e posições.

create extension if not exists pgcrypto with schema extensions;

/* ====================== Tabelas ====================== */
create table public.motoristas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  telefone text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
-- Nome único sem diferença de maiúsculas/acentos/espaços (igual ao app: "joão  silva" = "Joao Silva").
create or replace function public.chave_nome(t text) returns text
language sql immutable as $$
  select lower(regexp_replace(trim(translate(t,
    'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
    'aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC')), '\s+', ' ', 'g'))
$$;
create unique index motoristas_nome_unico on public.motoristas (public.chave_nome(nome));

create table public.perfis (               -- quem está logado (Supabase Auth)
  user_id uuid primary key references auth.users(id) on delete cascade,
  papel text not null check (papel in ('gestor','motorista')),
  motorista_id uuid references public.motoristas(id) on delete cascade,
  vinculado_em timestamptz not null default now(),
  check (papel = 'gestor' or motorista_id is not null)
);

create table public.caminhoes (
  id uuid primary key default gen_random_uuid(),
  placa text unique not null check (placa ~ '^([A-Z]{3}[0-9][A-Z0-9][0-9]{2})$'),
  modelo text, apelido text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null, telefone text,
  endereco text not null, complemento text, referencia text,
  place_id text, lat double precision not null, lng double precision not null,
  criado_em timestamptz not null default now()
);
create index clientes_nome on public.clientes (public.chave_nome(nome));

create table public.rotas (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  motorista_id uuid not null references public.motoristas(id),
  caminhao_id uuid references public.caminhoes(id),
  origem_lat double precision not null, origem_lng double precision not null,   -- padrão: a loja
  volta_para_loja boolean not null default true,
  status text not null default 'planejada'
    check (status in ('planejada','otimizada','em_andamento','concluida','cancelada')),
  otimizada_em timestamptz,
  distancia_prevista_m int, duracao_prevista_s int, polyline text,
  iniciada_em timestamptz, encerrada_em timestamptz,
  distancia_real_m int,
  vistoria_saida_ref text, vistoria_retorno_ref text,   -- id local da vistoria (por enquanto)
  criada_por uuid references auth.users(id) default auth.uid(),
  criada_em timestamptz not null default now()
);
create index rotas_data on public.rotas (data, motorista_id);
-- Regras de negócio: uma rota em andamento por motorista e por caminhão.
create unique index rotas_uma_em_andamento_motorista on public.rotas (motorista_id) where status = 'em_andamento';
create unique index rotas_uma_em_andamento_caminhao on public.rotas (caminhao_id) where status = 'em_andamento';

create table public.entregas (               -- cada parada da rota
  id uuid primary key default gen_random_uuid(),
  rota_id uuid not null references public.rotas(id) on delete cascade,
  cliente_id uuid references public.clientes(id),
  ordem int,                          -- ordem otimizada (1..n)
  ordem_digitada int,                 -- ordem em que o gerente digitou (para comparar com a otimizada)
  fixa text check (fixa in ('primeira','ultima')),
  descricao text,                     -- o que entregar / nº do pedido
  tempo_servico_min int not null default 10,
  janela_inicio time, janela_fim time,
  eta_prevista timestamptz,
  status text not null default 'pendente'
    check (status in ('pendente','a_caminho','no_local','entregue','nao_entregue')),
  saiu_para_em timestamptz,
  chegou_em timestamptz,
  chegada_automatica boolean,
  concluida_em timestamptz,
  recebedor_nome text, assinatura_url text, foto_url text,
  motivo_nao_entrega text,
  observacao text,
  lat_conclusao double precision, lng_conclusao double precision,
  distancia_conclusao_m int
);
create index entregas_rota on public.entregas (rota_id, ordem);

create table public.posicoes (               -- rastro GPS
  id bigint generated always as identity primary key,
  rota_id uuid references public.rotas(id) on delete cascade,
  motorista_id uuid not null references public.motoristas(id),
  registrada_em timestamptz not null,
  recebida_em timestamptz not null default now(),
  lat double precision not null, lng double precision not null,
  precisao_m real, velocidade_kmh real, bateria int,
  origem text check (origem in ('web','nativo'))
);
create index posicoes_rota on public.posicoes (rota_id, registrada_em);

create table public.configuracoes (chave text primary key, valor jsonb not null);

-- Segredos: sem nenhuma política RLS = ninguém lê pelo app. Só as funções abaixo.
create table public.segredos (chave text primary key, valor text not null);

-- Tentativas de vincular celular (contra quem tenta adivinhar a senha master).
create table public.tentativas_vinculo (
  id bigint generated always as identity primary key,
  user_id uuid, motorista_id uuid, ok boolean not null, em timestamptz not null default now()
);

/* ====================== Quem sou eu ====================== */
create or replace function public.eh_gestor() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where user_id = auth.uid() and papel = 'gestor')
$$;
create or replace function public.meu_motorista() returns uuid
language sql stable security definer set search_path = public as $$
  select p.motorista_id from perfis p join motoristas m on m.id = p.motorista_id
  where p.user_id = auth.uid() and p.papel = 'motorista' and m.ativo
$$;

-- Papel de quem está logado (o app chama ao abrir).
create or replace function public.sou() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select json_build_object('papel', p.papel, 'motorista_id', p.motorista_id, 'nome', m.nome)
       from perfis p left join motoristas m on m.id = p.motorista_id where p.user_id = auth.uid()),
    json_build_object('papel', null))
$$;

/* ====================== Login do motorista ====================== */
-- Lista de nomes para a tela "Toque no seu nome" (só id e nome; telefone não sai daqui).
create or replace function public.listar_motoristas() returns table (id uuid, nome text)
language sql stable security definer set search_path = public as $$
  select id, nome from motoristas where ativo and auth.uid() is not null order by nome
$$;

-- Vincula ESTE celular (sessão anônima) a um motorista. O gerente digita a senha master no celular.
create or replace function public.vincular_celular(p_motorista uuid, p_senha text) returns json
language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  v_hash text; v_falhas int; v_nome text;
begin
  if auth.uid() is null then raise exception 'sem_sessao'; end if;
  select nome into v_nome from motoristas where id = p_motorista and ativo;
  if v_nome is null then raise exception 'motorista_inexistente'; end if;
  if exists (select 1 from perfis where user_id = auth.uid() and papel = 'gestor') then
    raise exception 'sessao_de_gestor';
  end if;
  select count(*) into v_falhas from tentativas_vinculo
   where not ok and em > now() - interval '15 minutes'
     and (user_id = auth.uid() or motorista_id = p_motorista);
  if v_falhas >= 5 then raise exception 'muitas_tentativas'; end if;

  select valor into v_hash from segredos where chave = 'senha_master';
  if v_hash is null then raise exception 'sem_senha_master'; end if;
  if extensions.crypt(p_senha, v_hash) <> v_hash then
    insert into tentativas_vinculo (user_id, motorista_id, ok) values (auth.uid(), p_motorista, false);
    return json_build_object('ok', false);
  end if;

  insert into tentativas_vinculo (user_id, motorista_id, ok) values (auth.uid(), p_motorista, true);
  insert into perfis (user_id, papel, motorista_id) values (auth.uid(), 'motorista', p_motorista)
  on conflict (user_id) do update set motorista_id = excluded.motorista_id, papel = 'motorista', vinculado_em = now();
  return json_build_object('ok', true, 'motorista_id', p_motorista, 'nome', v_nome);
end $$;

/* ====================== Senha master (só o gestor) ====================== */
create or replace function public.tem_senha_master() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from segredos where chave = 'senha_master')
$$;
create or replace function public.definir_senha_master(p_nova text) returns void
language plpgsql volatile security definer set search_path = public, extensions as $$
begin
  if not eh_gestor() then raise exception 'so_gestor'; end if;
  if length(coalesce(p_nova, '')) < 4 then raise exception 'senha_curta'; end if;
  insert into segredos (chave, valor) values ('senha_master', extensions.crypt(p_nova, extensions.gen_salt('bf', 10)))
  on conflict (chave) do update set valor = excluded.valor;
end $$;

-- O gestor pode desvincular todos os celulares de um motorista (ex.: celular perdido).
create or replace function public.desvincular_celulares(p_motorista uuid) returns int
language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  if not eh_gestor() then raise exception 'so_gestor'; end if;
  delete from perfis where papel = 'motorista' and motorista_id = p_motorista;
  get diagnostics n = row_count;
  return n;
end $$;

-- Quantos celulares cada motorista tem vinculados (para a tela do gestor).
create or replace function public.celulares_por_motorista() returns table (motorista_id uuid, celulares bigint, ultimo timestamptz)
language sql stable security definer set search_path = public as $$
  select motorista_id, count(*), max(vinculado_em) from perfis
  where papel = 'motorista' and eh_gestor() group by motorista_id
$$;

revoke execute on function public.vincular_celular(uuid, text), public.definir_senha_master(text),
  public.desvincular_celulares(uuid), public.celulares_por_motorista(), public.tem_senha_master(),
  public.listar_motoristas(), public.sou(), public.eh_gestor(), public.meu_motorista() from public, anon;
grant execute on function public.vincular_celular(uuid, text), public.definir_senha_master(text),
  public.desvincular_celulares(uuid), public.celulares_por_motorista(), public.tem_senha_master(),
  public.listar_motoristas(), public.sou(), public.eh_gestor(), public.meu_motorista() to authenticated;

/* ====================== Tempos (calculados) ====================== */
create view public.entregas_tempos with (security_invoker = true) as
select e.*,
  extract(epoch from (e.chegou_em - e.saiu_para_em))::int  as deslocamento_s,
  extract(epoch from (e.concluida_em - e.chegou_em))::int  as tempo_no_cliente_s,
  extract(epoch from (e.chegou_em - e.eta_prevista))::int  as atraso_s
from public.entregas e;

create view public.rotas_tempos with (security_invoker = true) as
select r.*,
  extract(epoch from (r.encerrada_em - r.iniciada_em))::int as tempo_total_s,
  (select count(*) from public.entregas e where e.rota_id = r.id) as total_entregas,
  (select count(*) from public.entregas e where e.rota_id = r.id and e.status = 'entregue') as entregues,
  (select count(*) from public.entregas e where e.rota_id = r.id and e.status = 'nao_entregue') as nao_entregues
from public.rotas r;

/* ====================== Segurança (RLS) ====================== */
alter table public.motoristas enable row level security;
alter table public.perfis enable row level security;
alter table public.caminhoes enable row level security;
alter table public.clientes enable row level security;
alter table public.rotas enable row level security;
alter table public.entregas enable row level security;
alter table public.posicoes enable row level security;
alter table public.configuracoes enable row level security;
alter table public.segredos enable row level security;
alter table public.tentativas_vinculo enable row level security;

-- Gestor: lê e escreve tudo (exceto segredos e tentativas, só pelas funções).
create policy gestor_tudo on public.motoristas    for all to authenticated using (eh_gestor()) with check (eh_gestor());
create policy gestor_tudo on public.perfis        for all to authenticated using (eh_gestor()) with check (eh_gestor());
create policy gestor_tudo on public.caminhoes     for all to authenticated using (eh_gestor()) with check (eh_gestor());
create policy gestor_tudo on public.clientes      for all to authenticated using (eh_gestor()) with check (eh_gestor());
create policy gestor_tudo on public.rotas         for all to authenticated using (eh_gestor()) with check (eh_gestor());
create policy gestor_tudo on public.entregas      for all to authenticated using (eh_gestor()) with check (eh_gestor());
create policy gestor_tudo on public.posicoes      for all to authenticated using (eh_gestor()) with check (eh_gestor());
create policy gestor_tudo on public.configuracoes for all to authenticated using (eh_gestor()) with check (eh_gestor());

-- Motorista: só o que é dele.
create policy motorista_le on public.perfis for select to authenticated using (user_id = auth.uid());
create policy motorista_le on public.motoristas for select to authenticated using (id = meu_motorista());
create policy motorista_le on public.caminhoes for select to authenticated using (meu_motorista() is not null);
create policy motorista_le on public.configuracoes for select to authenticated using (meu_motorista() is not null);
create policy motorista_le on public.rotas for select to authenticated
  using (motorista_id = meu_motorista() and status <> 'cancelada');
create policy motorista_le on public.clientes for select to authenticated using (exists (
  select 1 from entregas e join rotas r on r.id = e.rota_id
  where e.cliente_id = clientes.id and r.motorista_id = meu_motorista()));
create policy motorista_le on public.entregas for select to authenticated using (exists (
  select 1 from rotas r where r.id = entregas.rota_id and r.motorista_id = meu_motorista()));
create policy motorista_executa on public.entregas for update to authenticated
  using (exists (select 1 from rotas r where r.id = entregas.rota_id and r.motorista_id = meu_motorista() and r.status = 'em_andamento'))
  with check (exists (select 1 from rotas r where r.id = entregas.rota_id and r.motorista_id = meu_motorista() and r.status = 'em_andamento'));
create policy motorista_le on public.posicoes for select to authenticated using (motorista_id = meu_motorista());
create policy motorista_envia on public.posicoes for insert to authenticated with check (
  motorista_id = meu_motorista() and exists (
    select 1 from rotas r where r.id = posicoes.rota_id and r.motorista_id = meu_motorista() and r.status = 'em_andamento'));

-- O motorista só mexe nos campos de EXECUÇÃO da entrega (status, horários, foto, assinatura, recebedor, motivo).
create or replace function public.protege_planejamento() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if eh_gestor() then return new; end if;
  if (new.rota_id, new.cliente_id, new.ordem, new.ordem_digitada, new.fixa, new.descricao, new.tempo_servico_min,
      new.janela_inicio, new.janela_fim, new.eta_prevista)
     is distinct from
     (old.rota_id, old.cliente_id, old.ordem, old.ordem_digitada, old.fixa, old.descricao, old.tempo_servico_min,
      old.janela_inicio, old.janela_fim, old.eta_prevista) then
    raise exception 'motorista_nao_altera_planejamento';
  end if;
  return new;
end $$;
create trigger entregas_protege_planejamento before update on public.entregas
  for each row execute function public.protege_planejamento();

/* ====================== Realtime e Storage (só existem no Supabase) ====================== */
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.rotas, public.entregas, public.posicoes, public.motoristas;
  end if;
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public) values ('entregas', 'entregas', false) on conflict (id) do nothing;
    -- Caminho do arquivo: <rota_id>/<entrega_id>-foto.jpg
    execute $p$create policy entregas_gestor on storage.objects for all to authenticated
      using (bucket_id = 'entregas' and public.eh_gestor()) with check (bucket_id = 'entregas' and public.eh_gestor())$p$;
    execute $p$create policy entregas_motorista_envia on storage.objects for insert to authenticated
      with check (bucket_id = 'entregas' and exists (select 1 from public.rotas r
        where r.id::text = (storage.foldername(name))[1] and r.motorista_id = public.meu_motorista()))$p$;
    execute $p$create policy entregas_motorista_le on storage.objects for select to authenticated
      using (bucket_id = 'entregas' and exists (select 1 from public.rotas r
        where r.id::text = (storage.foldername(name))[1] and r.motorista_id = public.meu_motorista()))$p$;
  end if;
end $$;

/* ====================== Dados iniciais ====================== */
insert into public.configuracoes (chave, valor) values
  ('loja', jsonb_build_object('nome', 'Amazonas Decorações', 'endereco', 'Av. Heráclito Graça, 111 - Fortaleza/CE',
                              'lat', -3.7336112, 'lng', -38.5236313)),  -- conferido no OpenStreetMap
  ('raio_chegada_m', '150'),
  ('intervalo_gps_s', '20'),
  ('distancia_gps_m', '50'),
  ('assinatura_obrigatoria', 'false')
on conflict (chave) do nothing;

insert into public.caminhoes (placa, modelo) values ('PNX2A61', 'VW Delivery 11.180') on conflict (placa) do nothing;
