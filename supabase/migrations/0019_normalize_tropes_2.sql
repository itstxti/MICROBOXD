-- Second normalisation pass (reviewed one by one): same theme under different names, never used together on the same series.
create table if not exists public.series_tropes_backup_0019 as select id, tropes from public.series;
alter table public.series_tropes_backup_0019 enable row level security;
create temp table _tm(k text primary key, c text) on commit drop;
insert into _tm values ('remorse','Regret'),('lostandfound','Lost Child'),('sweet','Sweet Love'),('sweet romance','Sweet Love'),('contemporary romance','Modern Romance'),('contempary romance','Modern Romance'),('urban romance','Urban');
update public.series s set tropes = (
  select array_agg(x order by o) from (
    select distinct on (lower(x)) x, o from (
      select coalesce(m.c, t) as x, ord as o
      from unnest(s.tropes) with ordinality as u(t, ord) left join _tm m on m.k = lower(btrim(t))
    ) y order by lower(x), o
  ) z)
where exists (select 1 from unnest(s.tropes) t join _tm m on m.k = lower(btrim(t)));
