-- Testes da segurança do banco. Rodar com: bash tests/banco/rodar.sh
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null
-- Usuários de teste: um gestor e dois celulares anônimos.
insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-0000000000a1', 'gestor@teste', false),
  ('00000000-0000-0000-0000-0000000000b1', null, true),
  ('00000000-0000-0000-0000-0000000000b2', null, true);
insert into perfis (user_id, papel) values ('00000000-0000-0000-0000-0000000000a1', 'gestor');

create function pg_temp.como(u text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u, false); execute 'set role authenticated'; end $$;
create function pg_temp.confere(cond boolean, msg text) returns void language plpgsql as $$
begin if not cond then raise exception 'FALHOU: %', msg; end if; raise notice 'ok - %', msg; end $$;

-- Gestor cadastra motoristas e a senha master
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
select pg_temp.confere((select papel from json_to_record(sou()) as x(papel text)) = 'gestor', 'sou() reconhece o gestor');
insert into motoristas (nome, telefone) values ('João Silva', '85999990000'), ('Maria Souza', null);
select definir_senha_master('4321');
select pg_temp.confere(tem_senha_master(), 'senha master criada');
do $$ begin
  insert into motoristas (nome) values ('  joao   SILVA ');
  raise exception 'FALHOU: aceitou nome repetido';
exception when unique_violation then raise notice 'ok - nome repetido (sem acento/maiúscula) é recusado'; end $$;
insert into caminhoes (placa, modelo) values ('ABC1D23', 'Ford Cargo 816');
do $$ begin
  insert into caminhoes (placa) values ('abc-123');
  raise exception 'FALHOU: aceitou placa inválida';
exception when check_violation then raise notice 'ok - placa inválida é recusada'; end $$;
reset role;

-- Celular novo (anônimo) vê só id e nome; não lê a tabela nem o telefone
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
select pg_temp.confere((select count(*) from listar_motoristas()) = 2, 'celular novo vê a lista de nomes');
select pg_temp.confere((select count(*) from motoristas) = 0, 'celular novo NÃO lê a tabela de motoristas (telefones)');
select pg_temp.confere((select count(*) from caminhoes) = 0, 'celular não vinculado não vê caminhões');
select pg_temp.confere((select papel from json_to_record(sou()) as x(papel text)) is null, 'celular novo ainda não tem papel');
select pg_temp.confere((select count(*) from segredos) = 0, 'ninguém lê a tabela de segredos');
do $$ begin
  perform definir_senha_master('0000');
  raise exception 'FALHOU: celular trocou a senha master';
exception when raise_exception then
  if sqlerrm like 'FALHOU%' then raise; end if;
  raise notice 'ok - celular não troca a senha master';
end $$;

-- Senha errada não vincula; senha certa vincula
select pg_temp.confere(not (vincular_celular((select id from listar_motoristas() where nome = 'João Silva'), '1111')->>'ok')::boolean, 'senha master errada não vincula');
select pg_temp.confere((vincular_celular((select id from listar_motoristas() where nome = 'João Silva'), '4321')->>'ok')::boolean, 'senha master certa vincula o celular ao João');
select pg_temp.confere((select nome from json_to_record(sou()) as x(nome text)) = 'João Silva', 'sou() devolve o João');
select pg_temp.confere((select count(*) from motoristas) = 1, 'João lê só a própria linha');
select pg_temp.confere((select count(*) from caminhoes) = 2, 'João vê os caminhões');
do $$ begin
  insert into motoristas (nome) values ('Intruso');
  raise exception 'FALHOU: motorista cadastrou motorista';
exception when insufficient_privilege then raise notice 'ok - motorista não cadastra motorista'; end $$;
reset role;

-- Gestor cria rotas para João e Maria
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
insert into clientes (id, nome, endereco, lat, lng) values
  ('00000000-0000-0000-0000-0000000000c1', 'Cliente A', 'Rua A, 1', -3.73, -38.52),
  ('00000000-0000-0000-0000-0000000000c2', 'Cliente B', 'Rua B, 2', -3.74, -38.53);
insert into rotas (id, data, motorista_id, origem_lat, origem_lng, status) values
  ('00000000-0000-0000-0000-0000000000d1', current_date, (select id from motoristas where nome = 'João Silva'), -3.73, -38.52, 'em_andamento'),
  ('00000000-0000-0000-0000-0000000000d2', current_date, (select id from motoristas where nome = 'Maria Souza'), -3.73, -38.52, 'otimizada');
insert into entregas (id, rota_id, cliente_id, ordem) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 1),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000c2', 1),
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c2', 2);
do $$ begin
  insert into rotas (data, motorista_id, origem_lat, origem_lng, status)
  values (current_date, (select id from motoristas where nome = 'João Silva'), 0, 0, 'em_andamento');
  raise exception 'FALHOU: duas rotas em andamento';
exception when unique_violation then raise notice 'ok - uma rota em andamento por motorista'; end $$;
reset role;

select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
select pg_temp.confere((select count(*) from rotas) = 1, 'João vê só a própria rota');
select pg_temp.confere((select count(*) from entregas) = 1, 'João vê só as próprias entregas');
select pg_temp.confere((select count(*) from clientes) = 1, 'João vê só os clientes da rota dele');
update entregas set status = 'entregue', chegou_em = now() - interval '12 minutes', concluida_em = now(), recebedor_nome = 'Ana',
  foto_url = '00000000-0000-0000-0000-0000000000d1/00000000-0000-0000-0000-0000000000e1-foto.jpg'
  where id = '00000000-0000-0000-0000-0000000000e1';
select pg_temp.confere((select tempo_no_cliente_s from entregas_tempos where id = '00000000-0000-0000-0000-0000000000e1') between 715 and 725, 'tempo no cliente calculado (12 min)');
do $$ begin
  update entregas set ordem = 9 where id = '00000000-0000-0000-0000-0000000000e1';
  raise exception 'FALHOU: motorista mudou a ordem';
exception when raise_exception then
  if sqlerrm like 'FALHOU%' then raise; end if;
  raise notice 'ok - motorista não altera o planejamento';
end $$;
update entregas set status = 'entregue' where id = '00000000-0000-0000-0000-0000000000e2';
select pg_temp.confere((select status from entregas_tempos where id = '00000000-0000-0000-0000-0000000000e2') is null, 'João não enxerga a entrega da Maria');
insert into posicoes (rota_id, motorista_id, registrada_em, lat, lng)
  values ('00000000-0000-0000-0000-0000000000d1', meu_motorista(), now(), -3.73, -38.52);
select pg_temp.confere(true, 'João envia posição na própria rota em andamento');
do $$ begin
  insert into posicoes (rota_id, motorista_id, registrada_em, lat, lng)
  values ('00000000-0000-0000-0000-0000000000d2', meu_motorista(), now(), -3.73, -38.52);
  raise exception 'FALHOU: posição na rota de outro';
exception when insufficient_privilege then raise notice 'ok - não envia posição na rota de outro'; end $$;
select pg_temp.confere((select tempo_no_cliente_s from entregas_tempos where id = '00000000-0000-0000-0000-0000000000e1') is not null
  and (select total_parada_s from entregas_tempos where id = '00000000-0000-0000-0000-0000000000e1') is null, 'total da parada só existe com saiu_para_em');
do $$ begin
  update entregas set status = 'entregue', recebedor_nome = 'Ana' where id = '00000000-0000-0000-0000-0000000000e3';
  raise exception 'FALHOU: entregou sem foto';
exception when check_violation then raise notice 'ok - "Entregue" exige foto'; end $$;
do $$ begin
  update entregas set status = 'nao_entregue', foto_url = 'x/y.jpg' where id = '00000000-0000-0000-0000-0000000000e3';
  raise exception 'FALHOU: não entregue sem motivo';
exception when check_violation then raise notice 'ok - "Não entregue" exige motivo'; end $$;
do $$ begin
  perform resumo_rota('00000000-0000-0000-0000-0000000000d2');
  raise exception 'FALHOU: João calculou o resumo da rota da Maria';
exception when raise_exception then
  if sqlerrm like 'FALHOU%' then raise; end if;
  raise notice 'ok - motorista não vê o resumo da rota de outro';
end $$;
select pg_temp.confere((select count(*) from desempenho_motoristas(current_date - 30, current_date)) = 0, 'motorista não vê o desempenho dos colegas');
do $$ begin
  perform limpar_posicoes_antigas();
  raise exception 'FALHOU: motorista rodou a limpeza';
exception when insufficient_privilege then raise notice 'ok - motorista não roda a limpeza'; end $$;
reset role;

-- Rastro simulado da rota do João (gestor grava os pontos com o horário que quiser):
--   50 s a 90 km/h (1 excesso), 100 m a 36 km/h, 12 min parado longe dos clientes e da loja (1 parada fora).
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
update rotas set iniciada_em = now() - interval '61 minutes' where id = '00000000-0000-0000-0000-0000000000d1';
insert into posicoes (rota_id, motorista_id, registrada_em, lat, lng, precisao_m, velocidade_kmh)
select '00000000-0000-0000-0000-0000000000d1', (select id from motoristas where nome = 'João Silva'),
       now() - interval '1 hour' + i * interval '10 seconds', -3.80 - i * 0.002248, -38.60, 8, 90
  from generate_series(0, 5) i;
insert into posicoes (rota_id, motorista_id, registrada_em, lat, lng, precisao_m, velocidade_kmh)
select '00000000-0000-0000-0000-0000000000d1', (select id from motoristas where nome = 'João Silva'),
       now() - interval '1 hour' + interval '60 seconds' + k * interval '10 seconds', -3.81214, -38.60, 8, case when k = 0 then 36 else 0 end
  from generate_series(0, 73) k;
insert into posicoes (rota_id, motorista_id, registrada_em, lat, lng, precisao_m, velocidade_kmh) values
  ('00000000-0000-0000-0000-0000000000d1', (select id from motoristas where nome = 'João Silva'),
   now() - interval '1 hour' + interval '800 seconds', -3.81304, -38.60, 8, 36),
  -- ruído: precisão ruim e salto impossível (são descartados)
  ('00000000-0000-0000-0000-0000000000d1', (select id from motoristas where nome = 'João Silva'),
   now() - interval '1 hour' + interval '805 seconds', -3.90, -38.60, 120, 0),
  ('00000000-0000-0000-0000-0000000000d1', (select id from motoristas where nome = 'João Silva'),
   now() - interval '1 hour' + interval '806 seconds', -3.95, -38.60, 5, 0);
do $$ begin
  insert into posicoes (rota_id, motorista_id, registrada_em, lat, lng)
  select rota_id, motorista_id, registrada_em, lat, lng from posicoes
   where rota_id = '00000000-0000-0000-0000-0000000000d1' order by registrada_em limit 1;
  raise exception 'FALHOU: aceitou ponto repetido';
exception when unique_violation then raise notice 'ok - ponto repetido (mesmo horário) é recusado'; end $$;
reset role;

select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
create temp table resumo as select encerrar_rota('00000000-0000-0000-0000-0000000000d1') as r;
select pg_temp.confere((select (r->>'status') from resumo) = 'concluida', 'João encerra a própria rota');
select pg_temp.confere((select (r->>'excessos')::int from resumo) = 1, 'resumo: 1 excesso acima de 80 km/h por 30 s ou mais');
select pg_temp.confere((select (r->>'paradas_fora')::int from resumo) = 1, 'resumo: 1 parada fora de entrega (12 min)');
select pg_temp.confere((select (r->>'pontos_descartados')::int from resumo) = 2, 'resumo: ruído descartado (precisão e salto)');
select pg_temp.confere((select (r->>'vel_maxima_kmh')::real from resumo) between 80 and 91, 'resumo: velocidade máxima (p98)');
select pg_temp.confere((select (r->>'distancia_real_m')::int from resumo) > 1300, 'resumo: distância real somada');
insert into posicoes (rota_id, motorista_id, registrada_em, lat, lng)
  values ('00000000-0000-0000-0000-0000000000d1', meu_motorista(), now() - interval '30 seconds', -3.73, -38.52);
select pg_temp.confere(true, 'fila offline: ponto antigo entra depois de encerrar a rota');
insert into gps_sem_sinal (rota_id, motorista_id, inicio, fim, motivo)
  values ('00000000-0000-0000-0000-0000000000d1', meu_motorista(), now() - interval '20 minutes', now() - interval '18 minutes', 'sem_posicao');
select pg_temp.confere(true, 'motorista registra intervalo sem sinal de GPS');
reset role;

select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
select pg_temp.confere((select excessos from desempenho_motoristas(current_date, current_date) where nome = 'João Silva') = 1, 'gestor vê o desempenho do João');
select pg_temp.confere((select count(*) from desempenho_motoristas(current_date, current_date)) = 2, 'desempenho lista todos os motoristas ativos');
reset role;

-- O outro celular (não vinculado) não vê nada, e é bloqueado após 5 senhas erradas
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
select pg_temp.confere((select count(*) from rotas) + (select count(*) from entregas) + (select count(*) from posicoes) = 0, 'celular não vinculado não vê rotas, entregas nem posições');
select vincular_celular((select id from listar_motoristas() where nome = 'Maria Souza'), 'x') from generate_series(1, 5);
do $$ begin
  perform vincular_celular((select id from listar_motoristas() where nome = 'Maria Souza'), '4321');
  raise exception 'FALHOU: não bloqueou depois de 5 erros';
exception when raise_exception then
  if sqlerrm like 'FALHOU%' then raise; end if;
  raise notice 'ok - bloqueia depois de 5 senhas erradas em 15 min (%)', sqlerrm;
end $$;
reset role;

-- Motorista desativado perde o acesso
update motoristas set ativo = false where nome = 'João Silva';
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
select pg_temp.confere((select count(*) from rotas) = 0, 'motorista desativado não vê mais as rotas');
reset role;
\o
\echo TODOS OS TESTES DO BANCO PASSARAM
