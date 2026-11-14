-- ============================================================
--  CONSELHO · servidor
--  Cole este script inteiro no SQL Editor do Supabase e toque em Run.
--  Pode rodar de novo quando quiser: ele não apaga nada.
-- ============================================================

-- O que os quatro enxergam uns dos outros.
create table if not exists public.conselho_perfis (
  quem        text primary key,
  publico     jsonb       not null default '{}'::jsonb,
  rev         bigint      not null default 0,
  atualizado  timestamptz not null default now()
);

-- O progresso inteiro de cada um. Ninguém lê isto pela internet:
-- só as duas funções lá embaixo, e só com a chave do assento.
create table if not exists public.conselho_cofres (
  quem        text primary key,
  chave       text        not null,
  estado      jsonb,
  atualizado  timestamptz not null default now()
);

alter table public.conselho_perfis enable row level security;
alter table public.conselho_cofres enable row level security;

-- Os quatro podem ler os perfis; ninguém altera a tabela direto.
do $$
begin
  if not exists (select 1 from pg_policies
                  where schemaname = 'public' and tablename = 'conselho_perfis'
                    and policyname = 'conselho_todos_leem') then
    create policy conselho_todos_leem on public.conselho_perfis
      for select to anon, authenticated using (true);
  end if;
end
$$;

-- Os quatro assentos. A chave não é a senha: é o resumo dela.
insert into public.conselho_cofres (quem, chave) values
  ('dokja',  'ddc24315af5836f8bd5047b8c1fb77647bbe3e81ce4a73f9428976e48ce00150'),
  ('zoro',   'c96a1cfd54c3e485037f597e9b0a0832e9ab111c9e74204211ac8d02189cc9b5'),
  ('takaba', '7597ae88cef4dc7c274abe995a480af03d94b08e133cbd6db409e6bfbcaff5b0'),
  ('ekko',   '591a1318a189c85a0e1c641c37c1a03076f243cc5483fcaf67e0217bd2387d3d')
on conflict (quem) do update set chave = excluded.chave;

insert into public.conselho_perfis (quem) values
  ('dokja'), ('zoro'), ('takaba'), ('ekko')
on conflict (quem) do nothing;

-- Gravar. Só passa com a chave do assento, e não deixa um aparelho
-- apagar calado o que outro aparelho do mesmo assento gravou depois.
create or replace function public.conselho_gravar(
  p_quem text, p_chave text, p_publico jsonb, p_estado jsonb,
  p_base bigint default null, p_forcar boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rev bigint;
begin
  if not exists (select 1 from conselho_cofres c where c.quem = p_quem and c.chave = p_chave) then
    return jsonb_build_object('ok', false, 'erro', 'chave');
  end if;
  if p_publico is null or p_estado is null
     or octet_length(p_publico::text) > 200000
     or octet_length(p_estado::text)  > 900000 then
    return jsonb_build_object('ok', false, 'erro', 'tamanho');
  end if;

  select p.rev into v_rev from conselho_perfis p where p.quem = p_quem for update;
  if not found then
    insert into conselho_perfis (quem) values (p_quem);
    v_rev := 0;
  end if;

  if v_rev > 0 and not coalesce(p_forcar, false) and (p_base is null or p_base <> v_rev) then
    return jsonb_build_object('ok', false, 'erro', 'conflito', 'rev', v_rev,
      'aparelho',   (select p.publico->>'aparelho' from conselho_perfis p where p.quem = p_quem),
      'atualizado', (select p.atualizado from conselho_perfis p where p.quem = p_quem));
  end if;

  update conselho_perfis
     set publico = p_publico, rev = v_rev + 1, atualizado = now()
   where quem = p_quem;
  update conselho_cofres
     set estado = p_estado, atualizado = now()
   where quem = p_quem;
  return jsonb_build_object('ok', true, 'rev', v_rev + 1);
end;
$$;

-- Abrir. Devolve o progresso guardado, para quem trocou de celular.
create or replace function public.conselho_abrir(p_quem text, p_chave text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_estado jsonb;
  v_rev bigint;
begin
  select c.estado into v_estado
    from conselho_cofres c where c.quem = p_quem and c.chave = p_chave;
  if not found then
    return jsonb_build_object('ok', false, 'erro', 'chave');
  end if;
  select p.rev into v_rev from conselho_perfis p where p.quem = p_quem;
  return jsonb_build_object('ok', true, 'estado', v_estado, 'rev', coalesce(v_rev, 0));
end;
$$;

-- Permissões, escritas uma a uma: os projetos novos do Supabase
-- não liberam mais nada sozinhos.
revoke all on function public.conselho_gravar(text, text, jsonb, jsonb, bigint, boolean) from public;
revoke all on function public.conselho_abrir(text, text) from public;
grant execute on function public.conselho_gravar(text, text, jsonb, jsonb, bigint, boolean) to anon, authenticated;
grant execute on function public.conselho_abrir(text, text) to anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on table public.conselho_perfis to anon, authenticated;
revoke all on table public.conselho_cofres from anon, authenticated;

notify pgrst, 'reload schema';
