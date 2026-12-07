-- Vistoria Amazonas — GPS pelo site, velocidade, foto obrigatória e resumo da rota.
-- Pré-requisito: 20261203000001_inicial.sql já rodou. Pode rodar mais de uma vez.

/* ============ 1. Configurações ============ */
insert into public.configuracoes (chave, valor) values
  ('limite_velocidade_kmh', '80'),
  ('alerta_excesso_s', '30'),
  ('velocidade_movimento_kmh', '5'),
  ('parada_fora_min', '10'),
  ('parada_fora_raio_m', '150'),
  ('gps_sem_sinal_s', '60'),
  ('gps_precisao_max_m', '50'),
  ('gps_salto_max_kmh', '150'),
  ('retencao_posicoes_dias', '90'),
  ('foto_entrega_obrigatoria', 'true')
on conflict (chave) do nothing;
-- VELOCIDADE.md: um ponto a cada 10 s (antes 20 s).
insert into public.configuracoes (chave, valor) values ('intervalo_gps_s', '10')
on conflict (chave) do update set valor = excluded.valor;

/* ============ 2. Colunas novas ============ */
alter table public.rotas
  add column if not exists distancia_movimento_m int,
  add column if not exists tempo_movimento_s int,
  add column if not exists vel_media_movimento_kmh real,
  add column if not exists vel_media_geral_kmh real,
  add column if not exists vel_maxima_kmh real,          -- percentil 98
  add column if not exists excessos int,
  add column if not exists tempo_acima_limite_s int,
  add column if not exists paradas_fora int,
  add column if not exists tempo_paradas_fora_s int,
  add column if not exists tempo_sem_sinal_s int,
  add column if not exists pontos_validos int,
  add column if not exists pontos_descartados int,
  add column if not exists resumo jsonb,                 -- detalhes: lista de excessos e de paradas fora
  add column if not exists resumo_em timestamptz;

alter table public.entregas
  add column if not exists chegou_lat double precision,
  add column if not exists chegou_lng double precision,
  add column if not exists distancia_chegada_m int,
  add column if not exists foto_em timestamptz;

alter table public.entregas drop constraint if exists entregas_motivo_valido;
alter table public.entregas add constraint entregas_motivo_valido check (motivo_nao_entrega is null
  or motivo_nao_entrega in ('cliente_ausente','endereco_errado','recusou','fechado','outro')) not valid;
-- Prova de entrega: foto obrigatória nos dois casos; nome de quem recebeu / motivo.
alter table public.entregas drop constraint if exists entregas_prova;
alter table public.entregas add constraint entregas_prova check (
  (status <> 'entregue' or (foto_url is not null and nullif(trim(recebedor_nome), '') is not null))
  and (status <> 'nao_entregue' or (foto_url is not null and motivo_nao_entrega is not null))) not valid;

-- O mesmo ponto não entra duas vezes (a fila offline pode reenviar).
create unique index if not exists posicoes_sem_repetir on public.posicoes (rota_id, registrada_em);
create index if not exists posicoes_idade on public.posicoes (registrada_em);

/* ============ 3. Intervalos sem sinal de GPS ============ */
create table if not exists public.gps_sem_sinal (
  id bigint generated always as identity primary key,
  rota_id uuid not null references public.rotas(id) on delete cascade,
  motorista_id uuid not null references public.motoristas(id),
  inicio timestamptz not null,
  fim timestamptz not null check (fim >= inicio),
  motivo text check (motivo in ('sem_posicao','permissao_negada','app_fechado','outro'))
);
create index if not exists gps_sem_sinal_rota on public.gps_sem_sinal (rota_id, inicio);
alter table public.gps_sem_sinal enable row level security;

/* ============ 4. Tempos (views recriadas com as colunas novas) ============ */
drop view if exists public.entregas_tempos;
create view public.entregas_tempos with (security_invoker = true) as
select e.*,
  extract(epoch from (e.chegou_em - e.saiu_para_em))::int    as deslocamento_s,
  extract(epoch from (e.concluida_em - e.chegou_em))::int    as tempo_no_cliente_s,
  extract(epoch from (e.concluida_em - e.saiu_para_em))::int as total_parada_s,
  extract(epoch from (e.chegou_em - e.eta_prevista))::int    as atraso_s
from public.entregas e;

drop view if exists public.rotas_tempos;
create view public.rotas_tempos with (security_invoker = true) as
select r.*,
  extract(epoch from (r.encerrada_em - r.iniciada_em))::int as tempo_total_s,
  (select count(*) from public.entregas e where e.rota_id = r.id) as total_entregas,
  (select count(*) from public.entregas e where e.rota_id = r.id and e.status = 'entregue') as entregues,
  (select count(*) from public.entregas e where e.rota_id = r.id and e.status = 'nao_entregue') as nao_entregues
from public.rotas r;

/* ============ 5. RLS: aceitar a fila offline até 48 h depois de encerrar ============ */
create or replace function public.rota_aceita_envio(p_rota uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from rotas r where r.id = p_rota and r.motorista_id = meu_motorista()
    and (r.status = 'em_andamento' or (r.status = 'concluida' and r.encerrada_em > now() - interval '48 hours')))
$$;

drop policy if exists motorista_envia on public.posicoes;
create policy motorista_envia on public.posicoes for insert to authenticated with check (
  motorista_id = meu_motorista() and rota_aceita_envio(rota_id) and registrada_em <= now() + interval '5 minutes');

drop policy if exists motorista_executa on public.entregas;
create policy motorista_executa on public.entregas for update to authenticated
  using (rota_aceita_envio(rota_id)) with check (rota_aceita_envio(rota_id));

drop policy if exists gestor_tudo on public.gps_sem_sinal;
create policy gestor_tudo on public.gps_sem_sinal for all to authenticated using (eh_gestor()) with check (eh_gestor());
drop policy if exists motorista_le on public.gps_sem_sinal;
create policy motorista_le on public.gps_sem_sinal for select to authenticated using (motorista_id = meu_motorista());
drop policy if exists motorista_envia on public.gps_sem_sinal;
create policy motorista_envia on public.gps_sem_sinal for insert to authenticated
  with check (motorista_id = meu_motorista() and rota_aceita_envio(rota_id));

/* ============ 6. Storage: bucket privado de fotos e assinaturas ============ */
-- Caminho: <rota_id>/<entrega_id>-foto.jpg  e  <rota_id>/<entrega_id>-assinatura.png
-- (Só existe no Supabase; no Postgres dos testes este bloco é pulado.)
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('entregas', 'entregas', false, 5242880, array['image/jpeg','image/png','image/webp'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

    drop policy if exists entregas_gestor on storage.objects;
    create policy entregas_gestor on storage.objects for all to authenticated
      using (bucket_id = 'entregas' and public.eh_gestor()) with check (bucket_id = 'entregas' and public.eh_gestor());
    drop policy if exists entregas_motorista_envia on storage.objects;
    create policy entregas_motorista_envia on storage.objects for insert to authenticated
      with check (bucket_id = 'entregas' and public.rota_aceita_envio(((storage.foldername(name))[1])::uuid));
    drop policy if exists entregas_motorista_troca on storage.objects;   -- reenvio da fila (upsert)
    create policy entregas_motorista_troca on storage.objects for update to authenticated
      using (bucket_id = 'entregas' and public.rota_aceita_envio(((storage.foldername(name))[1])::uuid))
      with check (bucket_id = 'entregas' and public.rota_aceita_envio(((storage.foldername(name))[1])::uuid));
    drop policy if exists entregas_motorista_le on storage.objects;
    create policy entregas_motorista_le on storage.objects for select to authenticated
      using (bucket_id = 'entregas' and exists (select 1 from public.rotas r
        where r.id::text = (storage.foldername(name))[1] and r.motorista_id = public.meu_motorista()));
  end if;
end $$;

/* ============ 7. Distância entre dois pontos (metros) ============ */
create or replace function public.dist_m(lat1 double precision, lng1 double precision,
                                         lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
$$;

/* ============ 8. Resumo da rota ============ */
-- Cálculo interno (sem checar quem chama): usado pelo resumo_rota, encerrar_rota e pela limpeza.
create or replace function public._calcular_resumo(p_rota uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  r rotas%rowtype; cfg jsonb;
  lim real; v_mov real; prec_max real; salto real; raio real; parada_s int; alerta_s int; gap_s int;
  loja_lat double precision; loja_lng double precision;
  p record; a record; tem_a boolean := false;
  d double precision; dt double precision; v_seg double precision; v_inst double precision;
  dist_total double precision := 0; dist_mov double precision := 0; t_mov double precision := 0;
  vels real[] := '{}'; validos int := 0; descartados int := 0; t_gap double precision := 0; t_sem double precision;
  exc_ini timestamptz; exc_fim timestamptz; exc_max real := 0; n_exc int := 0; t_exc double precision := 0; l_exc jsonb := '[]';
  par_ini timestamptz; par_fim timestamptz; par_lat double precision; par_lng double precision;
  n_par int := 0; t_par double precision := 0; l_par jsonb := '[]'; perto double precision;
  v_max real; total_s int; res jsonb;
begin
  select * into r from rotas where id = p_rota;
  if not found then raise exception 'rota_inexistente'; end if;
  select jsonb_object_agg(chave, valor) into cfg from configuracoes;
  lim      := coalesce((cfg->>'limite_velocidade_kmh')::real, 80);
  alerta_s := coalesce((cfg->>'alerta_excesso_s')::int, 30);
  v_mov    := coalesce((cfg->>'velocidade_movimento_kmh')::real, 5);
  parada_s := coalesce((cfg->>'parada_fora_min')::int, 10) * 60;
  raio     := coalesce((cfg->>'parada_fora_raio_m')::real, 150);
  gap_s    := coalesce((cfg->>'gps_sem_sinal_s')::int, 60);
  prec_max := coalesce((cfg->>'gps_precisao_max_m')::real, 50);
  salto    := coalesce((cfg->>'gps_salto_max_kmh')::real, 150);
  loja_lat := (cfg->'loja'->>'lat')::double precision;
  loja_lng := (cfg->'loja'->>'lng')::double precision;

  for p in select registrada_em as t, lat, lng, precisao_m, velocidade_kmh
             from posicoes where rota_id = p_rota order by registrada_em loop
    if p.precisao_m is not null and p.precisao_m > prec_max then descartados := descartados + 1; continue; end if;
    if not tem_a then a := p; tem_a := true; validos := 1; continue; end if;
    dt := extract(epoch from (p.t - a.t));
    if dt <= 0 then descartados := descartados + 1; continue; end if;          -- repetido
    d := dist_m(a.lat, a.lng, p.lat, p.lng);
    v_seg := d / dt * 3.6;
    if v_seg > salto then descartados := descartados + 1; continue; end if;   -- salto impossível
    validos := validos + 1;
    dist_total := dist_total + d;
    v_inst := case when p.velocidade_kmh between 0 and salto then p.velocidade_kmh else v_seg end;

    if dt > gap_s then
      t_gap := t_gap + dt;                       -- buraco sem sinal: não entra em velocidade
    else
      if v_seg >= v_mov then t_mov := t_mov + dt; dist_mov := dist_mov + d; end if;
      vels := vels || v_inst::real;
      -- excessos (só conta se durar >= alerta_excesso_s)
      if v_inst > lim then
        if exc_ini is null then exc_ini := a.t; exc_max := 0; end if;
        exc_fim := p.t; exc_max := greatest(exc_max, v_inst);
      elsif exc_ini is not null then
        if extract(epoch from (exc_fim - exc_ini)) >= alerta_s then
          n_exc := n_exc + 1; t_exc := t_exc + extract(epoch from (exc_fim - exc_ini));
          l_exc := l_exc || jsonb_build_object('inicio', exc_ini, 'fim', exc_fim, 'max_kmh', round(exc_max::numeric, 1));
        end if;
        exc_ini := null;
      end if;
    end if;

    -- paradas fora de entrega: parado (< v_mov) num raio de 150 m por mais de 10 min
    if v_seg < v_mov and par_ini is not null and dist_m(par_lat, par_lng, p.lat, p.lng) <= raio then
      par_fim := p.t;
    else
      if par_ini is not null and extract(epoch from (par_fim - par_ini)) >= parada_s then
        select min(dist_m(c.lat, c.lng, par_lat, par_lng)) into perto
          from entregas e join clientes c on c.id = e.cliente_id where e.rota_id = p_rota;
        if coalesce(perto, 1e9) > raio and (loja_lat is null or dist_m(loja_lat, loja_lng, par_lat, par_lng) > raio) then
          n_par := n_par + 1; t_par := t_par + extract(epoch from (par_fim - par_ini));
          l_par := l_par || jsonb_build_object('inicio', par_ini, 'fim', par_fim, 'lat', par_lat, 'lng', par_lng,
                                               'duracao_s', extract(epoch from (par_fim - par_ini))::int);
        end if;
      end if;
      par_ini := null;
      if v_seg < v_mov then par_ini := a.t; par_fim := p.t; par_lat := a.lat; par_lng := a.lng; end if;
    end if;
    a := p;
  end loop;

  -- fecha o que ficou aberto no fim
  if exc_ini is not null and extract(epoch from (exc_fim - exc_ini)) >= alerta_s then
    n_exc := n_exc + 1; t_exc := t_exc + extract(epoch from (exc_fim - exc_ini));
    l_exc := l_exc || jsonb_build_object('inicio', exc_ini, 'fim', exc_fim, 'max_kmh', round(exc_max::numeric, 1));
  end if;
  if par_ini is not null and extract(epoch from (par_fim - par_ini)) >= parada_s then
    select min(dist_m(c.lat, c.lng, par_lat, par_lng)) into perto
      from entregas e join clientes c on c.id = e.cliente_id where e.rota_id = p_rota;
    if coalesce(perto, 1e9) > raio and (loja_lat is null or dist_m(loja_lat, loja_lng, par_lat, par_lng) > raio) then
      n_par := n_par + 1; t_par := t_par + extract(epoch from (par_fim - par_ini));
      l_par := l_par || jsonb_build_object('inicio', par_ini, 'fim', par_fim, 'lat', par_lat, 'lng', par_lng,
                                           'duracao_s', extract(epoch from (par_fim - par_ini))::int);
    end if;
  end if;

  select percentile_cont(0.98) within group (order by x) into v_max from unnest(vels) x;
  select greatest(t_gap, coalesce(sum(extract(epoch from (fim - inicio))), 0)) into t_sem
    from gps_sem_sinal where rota_id = p_rota;
  total_s := extract(epoch from (coalesce(r.encerrada_em, now()) - r.iniciada_em))::int;

  update rotas set
    distancia_real_m        = round(dist_total),
    distancia_movimento_m   = round(dist_mov),
    tempo_movimento_s       = round(t_mov),
    vel_media_movimento_kmh = case when t_mov > 0 then round((dist_mov / t_mov * 3.6)::numeric, 1) end,
    vel_media_geral_kmh     = case when total_s > 0 then round((dist_total / total_s * 3.6)::numeric, 1) end,
    vel_maxima_kmh          = round(v_max::numeric, 1),
    excessos                = n_exc,
    tempo_acima_limite_s    = round(t_exc),
    paradas_fora            = n_par,
    tempo_paradas_fora_s    = round(t_par),
    tempo_sem_sinal_s       = round(t_sem),
    pontos_validos          = validos,
    pontos_descartados      = descartados,
    resumo = jsonb_build_object('limite_kmh', lim, 'tempo_total_s', total_s,
                                'excessos', l_exc, 'paradas_fora', l_par,
                                'entregues',     (select count(*) from entregas where rota_id = p_rota and status = 'entregue'),
                                'nao_entregues', (select count(*) from entregas where rota_id = p_rota and status = 'nao_entregue')),
    resumo_em = now()
  where id = p_rota
  returning to_jsonb(rotas.*) into res;
  return res;
end $$;

-- O que o app chama: o gestor (qualquer rota) ou o motorista (só a dele).
create or replace function public.resumo_rota(rota_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
begin
  if not (eh_gestor() or exists (select 1 from rotas r where r.id = resumo_rota.rota_id and r.motorista_id = meu_motorista())) then
    raise exception 'sem_permissao';
  end if;
  return _calcular_resumo(resumo_rota.rota_id);
end $$;

/* ============ 9. Iniciar / encerrar rota (o motorista não tem UPDATE em rotas) ============ */
create or replace function public.iniciar_rota(p_rota uuid, p_vistoria_saida text, p_em timestamptz default now())
returns void language plpgsql volatile security definer set search_path = public as $$
declare v_em timestamptz := least(coalesce(p_em, now()), now());
begin
  if exists (select 1 from rotas where id = p_rota and motorista_id = meu_motorista() and status = 'em_andamento') then
    return;                                    -- reenvio da fila: já iniciada
  end if;
  if not exists (select 1 from rotas where id = p_rota and motorista_id = meu_motorista() and status in ('planejada','otimizada')) then
    raise exception 'rota_indisponivel';
  end if;
  update rotas set status = 'em_andamento', iniciada_em = v_em, vistoria_saida_ref = p_vistoria_saida where id = p_rota;
  update entregas set status = 'a_caminho', saiu_para_em = v_em
   where id = (select id from entregas where rota_id = p_rota and status = 'pendente' order by ordem nulls last limit 1);
end $$;

create or replace function public.encerrar_rota(p_rota uuid, p_em timestamptz default now())
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_em timestamptz := least(coalesce(p_em, now()), now());
begin
  if not exists (select 1 from rotas where id = p_rota and motorista_id = meu_motorista() and status in ('em_andamento','concluida')) then
    raise exception 'rota_indisponivel';
  end if;
  update rotas set status = 'concluida', encerrada_em = v_em where id = p_rota and status = 'em_andamento';
  return _calcular_resumo(p_rota);
end $$;

create or replace function public.registrar_vistoria_retorno(p_rota uuid, p_ref text)
returns void language sql volatile security definer set search_path = public as $$
  update rotas set vistoria_retorno_ref = p_ref
   where id = p_rota and motorista_id = meu_motorista() and status = 'concluida';
$$;

/* ============ 10. Desempenho dos motoristas (só o gestor) ============ */
create or replace function public.desempenho_motoristas(p_de date, p_ate date)
returns table (motorista_id uuid, nome text, rotas bigint, entregas bigint, entregues bigint, nao_entregues bigint,
  km numeric, tempo_total_s bigint, tempo_movimento_s bigint, vel_media_movimento_kmh numeric,
  vel_media_geral_kmh numeric, vel_maxima_kmh real, excessos bigint, paradas_fora bigint, tempo_medio_parada_s numeric)
language sql stable security definer set search_path = public as $$
  with rr as (
    select * from rotas where data between p_de and p_ate and status = 'concluida'),
  ee as (
    select et.rota_id, count(*) n,
           count(*) filter (where et.status = 'entregue') ok,
           count(*) filter (where et.status = 'nao_entregue') nok,
           sum(et.total_parada_s) soma_parada, count(et.total_parada_s) n_parada
      from entregas_tempos et where et.rota_id in (select id from rr) group by et.rota_id)
  select m.id, m.nome, count(rr.id),
    coalesce(sum(ee.n), 0)::bigint, coalesce(sum(ee.ok), 0)::bigint, coalesce(sum(ee.nok), 0)::bigint,
    round(coalesce(sum(rr.distancia_real_m), 0) / 1000.0, 1),
    coalesce(sum(extract(epoch from (rr.encerrada_em - rr.iniciada_em))), 0)::bigint,
    coalesce(sum(rr.tempo_movimento_s), 0)::bigint,
    round(sum(rr.distancia_movimento_m) * 3.6 / nullif(sum(rr.tempo_movimento_s), 0), 1),
    round(sum(rr.distancia_real_m) * 3.6 / nullif(sum(extract(epoch from (rr.encerrada_em - rr.iniciada_em))), 0), 1),
    max(rr.vel_maxima_kmh),
    coalesce(sum(rr.excessos), 0)::bigint, coalesce(sum(rr.paradas_fora), 0)::bigint,
    round(sum(ee.soma_parada)::numeric / nullif(sum(ee.n_parada), 0), 0)
  from motoristas m
  left join rr on rr.motorista_id = m.id
  left join ee on ee.rota_id = rr.id
  where m.ativo and eh_gestor()
  group by m.id, m.nome
$$;

/* ============ 11. Limpeza: pontos de GPS com mais de 90 dias ============ */
create or replace function public.limpar_posicoes_antigas() returns int
language plpgsql volatile security definer set search_path = public as $$
declare dias int; n int; rid uuid;
begin
  select (valor #>> '{}')::int into dias from configuracoes where chave = 'retencao_posicoes_dias';
  dias := coalesce(dias, 90);
  -- garante o resumo antes de apagar o rastro
  for rid in select distinct p.rota_id from posicoes p join rotas r on r.id = p.rota_id
              where p.registrada_em < now() - make_interval(days => dias) and r.resumo_em is null loop
    perform _calcular_resumo(rid);
  end loop;
  delete from posicoes where registrada_em < now() - make_interval(days => dias);
  get diagnostics n = row_count;
  delete from gps_sem_sinal where fim < now() - make_interval(days => dias);
  return n;
end $$;

/* ============ 12. Permissões das funções ============ */
revoke execute on function public._calcular_resumo(uuid), public.limpar_posicoes_antigas()
  from public, anon, authenticated;
revoke execute on function public.resumo_rota(uuid), public.iniciar_rota(uuid, text, timestamptz),
  public.encerrar_rota(uuid, timestamptz), public.registrar_vistoria_retorno(uuid, text),
  public.desempenho_motoristas(date, date), public.rota_aceita_envio(uuid) from public, anon;
grant execute on function public.resumo_rota(uuid), public.iniciar_rota(uuid, text, timestamptz),
  public.encerrar_rota(uuid, timestamptz), public.registrar_vistoria_retorno(uuid, text),
  public.desempenho_motoristas(date, date), public.rota_aceita_envio(uuid) to authenticated;

/* ============ 13. Job diário (03:30 em Fortaleza = 06:30 UTC) ============ */
-- (No Postgres dos testes não há pg_cron; o bloco é pulado.)
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.unschedule('limpar-posicoes-90d') where exists (select 1 from cron.job where jobname = 'limpar-posicoes-90d');
    perform cron.schedule('limpar-posicoes-90d', '30 6 * * *', 'select public.limpar_posicoes_antigas()');
  else
    raise notice 'pg_cron não disponível: ligue em Database > Extensions e rode esta migration de novo.';
  end if;
end $$;
