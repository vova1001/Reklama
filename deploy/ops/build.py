import json
from pathlib import Path

panels = []


def panel(x, y, w, h, title, expr, unit="short", kind="timeseries", label="{{service}}"):
    import re
    expr = re.sub(r"dealdo_[a-z0-9_]+", lambda m: m[0] + '{env="$env"}', expr)
    expr = expr.replace('alertstate="firing"', 'alertstate="firing",env=~"$env|^$"')
    expr = expr.replace('{job="dealdo"}', '{job="dealdo",env="$env"}')
    logs = kind == "logs"
    ds = {"type": "loki" if logs else "prometheus", "uid": "logs" if logs else "prom"}
    cfg = {"unit": unit, "decimals": 1}
    options = {}
    if kind == "stat":
        options = {"colorMode": "background", "reduceOptions": {"calcs": ["lastNotNull"]}}
        cfg["color"] = {"mode": "fixed", "fixedColor": "blue"}
        if expr.startswith(("dealdo_up", "dealdo_enabled")):
            cfg.update(decimals=0, color={"mode": "thresholds"}, thresholds={"mode":"absolute","steps":[{"color":"red","value":None},{"color":"green","value":1}]})
    panels.append(dict(id=len(panels)+1, title=title, type=kind, gridPos=dict(x=x,y=y,w=w,h=h),
                       datasource=ds, targets=[dict(refId="A", expr=expr, legendFormat=label, datasource=ds, instant=kind=="stat")],
                       fieldConfig=dict(defaults=cfg, overrides=[]), options=options))


panel(0,0,5,6,"$env · мониторинг включён","dealdo_enabled",kind="stat",label="$env")
panels[-1]["fieldConfig"]["defaults"].update(color=dict(mode="fixed",fixedColor="blue"),
    mappings=[dict(type="value",options={"0":dict(text="Ожидает релиза"),"1":dict(text="Включён")})])
panel(5,0,19,6,"$env · доступность сервисов и проверок · 1 работает / 0 ошибка","dealdo_up",kind="stat")
for i,(title,expr,unit) in enumerate([
    ("Алерты · в работе",'sum(ALERTS{alertstate="firing"}) or vector(0)',"short"),
    ("Возраст замера","time()-dealdo_sample_seconds","s"),
    ("Сертификат $env","dealdo_certificate_days","d"),
    ("Диск VPS","dealdo_disk_percent","percent"),
    ("Размер БД","dealdo_db_bytes","bytes"),
    ("Redis","dealdo_redis_used_memory","bytes")]):
    panel(i*4,6,4,4,title,expr,unit,"stat"," ")
for i,(title,expr,unit,label) in enumerate([
    ("CPU VPS · общий",'100*(1-avg(rate(node_cpu_seconds_total{mode="idle"}[3m])))',"percent","CPU"),
    ("RAM VPS · общая","100*(1-node_memory_MemAvailable_bytes/node_memory_MemTotal_bytes)","percent","RAM"),
    ("Проверки HTTPS","dealdo_latency_ms","ms","{{service}}"),
    ("CPU контейнеров · 100% на ядро","dealdo_cpu_percent","percent","{{service}}"),
    ("RAM контейнеров · доля лимита","dealdo_memory_percent","percent","{{service}}"),
    ("API · запросов в секунду","dealdo_rps","reqps","RPS"),
    ("API · p95 за интервал","dealdo_p95_ms","ms","p95"),
    ("Ответы 5xx за интервал","dealdo_errors","short","5xx"),
    ("Подключения PostgreSQL","dealdo_db_connections","short","connections"),
    ("Redis · операций в секунду","dealdo_redis_instantaneous_ops_per_sec","ops","ops"),
    ("Активные оповещения",'ALERTS{alertstate="firing"}',"short","{{alertname}} {{service}}"),
    ("Самопроверка мониторинга","up","short","{{instance}}")]):
    panel(i%3*8,10+i//3*7,8,7,title,expr,unit,label=label)
panel(0,38,8,10,"Ошибки браузера · страницы за интервал","dealdo_js_errors",label="JS")
panel(8,38,16,10,"События · без параметров запроса и содержимого ошибок",'{job="dealdo"}',"short","logs")
Path("dashboards/dealdo.json").write_text(json.dumps(dict(title="DealDo · DEV / PROD",uid="dealdo-dev",schemaVersion=39,version=1,
    templating={"list":[dict(type="custom",name="env",label="Окружение",query="dev,prod",
        current=dict(text="dev",value="dev"),options=[dict(text=v,value=v,selected=v=="dev") for v in ("dev","prod")])]},
    refresh="30s",time={"from":"now-3h","to":"now"},panels=panels), ensure_ascii=False))
