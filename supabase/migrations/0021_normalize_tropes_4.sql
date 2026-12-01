-- Fourth normalisation pass (after the GoodShort import): same themes under different names (mirrors TALIAS in js/core.js).
create table if not exists public.series_tropes_backup_0021 as select id, tropes from public.series;
alter table public.series_tropes_backup_0021 enable row level security;
create temp table _tm(k text primary key, c text) on commit drop;
insert into _tm values ('reborn','Rebirth'),('cheating','Betrayal/Cheating'),('hate','Love-Hate'),('hate-love','Love-Hate'),('enemies-to-lovers','Enemies to Lovers'),('flash-marriage','Flash Marriage'),('athletes','Athlete'),('boxers','Athlete'),('concealed identity','Hidden Identity'),('misidentification','Mistaken Identity'),('memory loss','Amnesia'),('heiress','Heiress/Socialite'),('royal','Royalty/Nobility'),('princess','Royalty/Nobility'),('queen','Royalty/Nobility'),('empress','Royalty/Nobility'),('finding relatives','Family Reunion'),('gay','LGBTQ+'),('bl','LGBTQ+'),('historial','Historical Romance'),('oriental fantasy','Eastern Fantasy'),('superpower','Super Power'),('god of war','Super Warrior'),('goddess of war','Super Warrior'),('scheming','Schemes'),('society','Elite'),('young','Youth'),('mid-aged love','Midlife'),('entertainment','Celebrity'),('professor','Teacher'),('secretary','Assistant'),('attorney','Legal Justice'),('wizard','Magic'),('slave','Servant'),('bullying','Campus Bullying'),('genius','Prodigy');
update public.series s set tropes = coalesce((
  select array_agg(x order by o) from (
    select distinct on (lower(x)) x, o from (
      select coalesce(m.c, t) as x, ord as o
      from unnest(s.tropes) with ordinality as u(t, ord) left join _tm m on m.k = lower(btrim(t))
    ) y order by lower(x), o
  ) z), '{}')
where exists (select 1 from unnest(s.tropes) t join _tm m on m.k = lower(btrim(t)));
