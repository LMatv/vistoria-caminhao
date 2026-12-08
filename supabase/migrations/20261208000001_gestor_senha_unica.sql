-- Área do gestor sem e-mail: entra só com a senha master (a mesma que vincula os celulares).
-- O aparelho do gestor abre uma sessão anônima própria; a senha certa transforma essa sessão em gestor.
-- Se ainda não existe senha master, a primeira senha digitada na Área do gestor vira a senha master.

create or replace function public.entrar_gestor(p_senha text) returns json
language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  v_hash text; v_falhas int;
begin
  if auth.uid() is null then raise exception 'sem_sessao'; end if;
  if exists (select 1 from perfis where user_id = auth.uid() and papel = 'motorista') then
    raise exception 'sessao_de_motorista';
  end if;
  -- Contra quem tenta adivinhar: no máximo 10 erros em 15 min (contando todos os aparelhos).
  select count(*) into v_falhas from tentativas_vinculo
   where not ok and motorista_id is null and em > now() - interval '15 minutes';
  if v_falhas >= 10 then raise exception 'muitas_tentativas'; end if;

  select valor into v_hash from segredos where chave = 'senha_master';
  if v_hash is null then
    -- Primeira vez: cria a senha master com o que foi digitado.
    if length(coalesce(p_senha, '')) < 4 then raise exception 'senha_curta'; end if;
    insert into segredos (chave, valor) values ('senha_master', extensions.crypt(p_senha, extensions.gen_salt('bf', 10)));
  elsif extensions.crypt(p_senha, v_hash) <> v_hash then
    insert into tentativas_vinculo (user_id, motorista_id, ok) values (auth.uid(), null, false);
    return json_build_object('ok', false);
  end if;

  insert into tentativas_vinculo (user_id, motorista_id, ok) values (auth.uid(), null, true);
  insert into perfis (user_id, papel, motorista_id) values (auth.uid(), 'gestor', null)
  on conflict (user_id) do update set papel = 'gestor', motorista_id = null, vinculado_em = now();
  return json_build_object('ok', true);
end $$;

revoke execute on function public.entrar_gestor(text) from public, anon;
grant execute on function public.entrar_gestor(text) to authenticated;
