import json
from pathlib import Path

panels = []


def panel(x, y, w, h, title, expr, unit="short", kind="timeseries", label="{{service}}"):
    import re
    # Scope every DealDo series to the selected deployment.
    expr = re.sub(r'\bdealdo_[a-z0-9_]+\b(\{)?', lambda m:
                  m[0] + 'env="$env",' if m[1] else m[0] + '{env="$env"}', expr)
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
                       datasource=ds, targets=[dict(refId="A", expr=expr, legendFormat=label, datasource=ds, instant=kind=="stat", range=kind!="stat")],
                       fieldConfig=dict(defaults=cfg, overrides=[]), options=options))


panel(0,0,5,6,"$env · мониторинг включён","dealdo_enabled",kind="stat",label="$env")
panels[-1]["fieldConfig"]["defaults"].update(color=dict(mode="fixed",fixedColor="blue"),
    mappings=[dict(type="value",options={"0":dict(text="Ожидает релиза"),"1":dict(text="Включён")})])
panel(5,0,19,6,"$env · доступность сервисов и проверок · 1 работает / 0 ошибка","dealdo_up or dealdo_live_up",kind="stat")
for i,(title,expr,unit) in enumerate([
    ("Алерты · в работе",'sum(ALERTS{alertstate="firing"}) or vector(0)',"short"),
    ("Возраст замера API","time()-dealdo_live_seconds","s"),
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
    ("API · запросов в секунду","sum(rate(dealdo_http_requests_total[2m]))","reqps","RPS"),
    ("API · p95 за 5 мин","histogram_quantile(0.95,sum by (le) (rate(dealdo_http_duration_seconds_bucket[5m])))","s","p95"),
    ("Ответы 5xx · оценка за 5 мин","increase(dealdo_backend_5xx_total[5m])","short","5xx"),
    ("Подключения PostgreSQL","dealdo_db_connections","short","connections"),
    ("Redis · операций в секунду","dealdo_redis_instantaneous_ops_per_sec","ops","ops"),
    ("Активные оповещения",'ALERTS{alertstate="firing"}',"short","{{alertname}} {{service}}"),
    ("Самопроверка мониторинга","up","short","{{instance}}")]):
    panel(i%3*8,10+i//3*7,8,7,title,expr,unit,label=label)
panel(0,38,8,10,"Сообщения браузера · оценка за 5 мин","increase(dealdo_browser_reports_total[5m])",label="JS")
panel(8,38,16,10,"События · без параметров запроса и содержимого ошибок",'{job="dealdo"}',"short","logs")


def save(file, title, uid, other, link, variables=()):
    env = dict(type="custom", name="env", label="Окружение", query="dev,prod",
               current=dict(text="dev", value="dev"),
               options=[dict(text=v, value=v, selected=v == "dev") for v in ("dev", "prod")])
    board = dict(title=title, uid=uid, schemaVersion=39, version=3,
                 templating={"list": [env, *variables]}, refresh="15s",
                 time={"from": "now-3h", "to": "now"}, panels=panels,
                 links=[dict(type="link", title=link, url="/d/" + other + "?var-env=$env",
                             includeVars=False, keepTime=True, targetBlank=False, icon="dashboard")])
    Path("dashboards/" + file + ".json").write_text(json.dumps(board, ensure_ascii=False) + "\n")


def grid(y, items):
    for i, (title, expr, unit, label) in enumerate(items):
        panel(i % 3 * 8, y + i // 3 * 7, 8, 7, title, expr, unit, label=label)


grid(48, [
    ("Память контейнеров · использование", "dealdo_memory_bytes", "bytes", "{{service}}"),
    ("Память контейнеров · лимиты", "dealdo_memory_limit_bytes", "bytes", "{{service}}"),
    ("PostgreSQL · занято подключений, % от лимита сервера", "100*dealdo_db_connections/dealdo_db_max_connections", "percent", "БД"),
    ("PostgreSQL · активные запросы", "dealdo_db_active", "short", "Активные"),
    ("PostgreSQL · выполняются дольше 1 с", "dealdo_db_slow", "short", "Долгие"),
    ("PostgreSQL · ждут блокировки", "dealdo_db_lock_waits", "short", "Ожидают"),
    ("PostgreSQL · транзакции / с", "rate(dealdo_db_commits_total[2m])", "ops", "COMMIT"),
    ("PostgreSQL · попадания в буферный кеш", "100*rate(dealdo_db_cache_hits_total[5m])/(rate(dealdo_db_cache_hits_total[5m])+rate(dealdo_db_blocks_read_total[5m]))", "percent", "Кеш"),
    ("PostgreSQL · взаимоблокировки за 15 мин", "increase(dealdo_db_deadlocks[15m])", "short", "Deadlocks"),
    ("Redis · занято от maxmemory", "100*dealdo_redis_used_memory/(dealdo_redis_maxmemory > 0)", "percent", "Redis"),
    ("Redis · память", "dealdo_redis_used_memory", "bytes", "Занято"),
    ("Redis · подключения", "dealdo_redis_connected_clients", "short", "Клиенты"),
    ("Redis · попадания в кеш", "100*rate(dealdo_redis_keyspace_hits[5m])/(rate(dealdo_redis_keyspace_hits[5m])+rate(dealdo_redis_keyspace_misses[5m]))", "percent", "Попадания"),
    ("Redis · вытеснения за 5 мин", "increase(dealdo_redis_evicted_keys[5m])", "short", "Ключи"),
    ("Redis · ответы с ошибкой за 5 мин", "increase(dealdo_redis_total_error_replies[5m])", "short", "Ошибки"),
])
for target, expr, label in [(6, "rate(dealdo_db_rollbacks_total{env=\"$env\"}[2m])", "ROLLBACK"), (10, "dealdo_redis_maxmemory{env=\"$env\"}", "Лимит")]:
    chart = panels[22 + target]
    chart["targets"].append(dict(chart["targets"][0], refId="B", expr=expr, legendFormat=label))
panel(0,83,12,5,"Настройки · 1 есть / 0 нет · проверка доставки отдельно","dealdo_integration_configured",kind="stat")
panel(12,83,6,5,"Последняя проверенная копия · возраст","time() - (dealdo_backup_seconds > 0)","s","stat"," ")
panels[-1]["fieldConfig"]["defaults"]["noValue"] = "Нет копии"
panel(18,83,6,5,"Сбои Sentry · 5 мин","max_over_time(dealdo_sentry_failures[5m]) > bool 0","short","stat"," ")
panel(0,88,12,6,"Перезапуски Docker · 15 мин","increase(dealdo_container_restarts_total[15m])")
panel(12,88,12,6,"Sentry · принято за интервал сбора","dealdo_sentry_accepted")
panel(0,94,12,6,"Ответы 401, 403, 429 · 5 мин",'sum by(status) (increase(dealdo_http_requests_total{status=~"401|403|429"}[5m]))',"short","timeseries","{{status}}")
panel(12,94,12,6,"Авторизация · 5xx за 5 мин",'sum by(route) (increase(dealdo_http_requests_total{route=~"/api/auth/.+",status=~"5.."}[5m]))',"short","timeseries","{{route}}")
panel(0,100,12,6,"VPS · остановленные из-за нехватки памяти процессы · 10 мин",
      "increase(node_vmstat_oom_kill[10m])",label="OOM")
panel(12,100,12,6,"Telegram · сбои отправки Alertmanager · 10 мин",
      'sum(increase(alertmanager_notifications_failed_total{integration="telegram"}[10m])) or vector(0)',label="Сбои")
save("dealdo", "DealDo · DEV / PROD", "dealdo-dev", "dealdo-http", "Маршруты и ошибки API")

panels = []
route = dict(name="route", label="Маршрут", type="query", datasource=dict(type="prometheus", uid="prom"),
             query='label_values(dealdo_http_requests_total{env="$env"}, route)', refresh=1,
             multi=True, includeAll=True, allValue=".*", current=dict(text="All", value="$__all"), options=[])
method = dict(name="method", label="Метод", type="custom", query="GET,POST,PUT,PATCH,DELETE,HEAD,OPTIONS,OTHER",
              multi=True, includeAll=True, allValue=".*", current=dict(text="All", value="$__all"), options=[])
code = dict(name="support", label="Код обращения · только журнал", type="textbox", query="",
            current=dict(text="", value=""), options=[])
filters = 'route=~"$route",method=~"$method"'
requests = "dealdo_http_requests_total{" + filters + "}"
buckets = "dealdo_http_duration_seconds_bucket{" + filters + "}"
failures = requests[:-1] + ',status=~"5.."}'
client = requests[:-1] + ',status=~"4.."}'
legend = "{{method}} {{route}}"
for i, (title, expr, unit) in enumerate([
    ("Запросы · оценка за период", f"round(sum(increase({requests}[$__range])))", "short"),
    ("Запросов / с · 2 мин", f"sum(rate({requests}[2m]))", "reqps"),
    ("4xx · оценка за период", f"round(sum(increase({client}[$__range]))) or (0*sum({requests}))", "short"),
    ("5xx · оценка за период", f"round(sum(increase({failures}[$__range]))) or (0*sum({requests}))", "short"),
    ("p95 · 5 мин", f"histogram_quantile(0.95,sum by (le)(rate({buckets}[5m])))", "s"),
    ("p99 · 5 мин", f"histogram_quantile(0.99,sum by (le)(rate({buckets}[5m])))", "s"),
]):
    panel(i*4, 0, 4, 4, title, expr, unit, "stat", " ")
grid(4, [
    ("Запросы / с · 10 самых нагруженных", f"topk(10,sum by(method,route)(rate({requests}[2m])))", "reqps", legend),
    ("HTTP-коды / с", f"sum by(status)(rate({requests}[2m]))", "reqps", "{{status}}"),
    ("p95 по маршрутам · 5 мин", f"topk(10,histogram_quantile(0.95,sum by(le,method,route)(rate({buckets}[5m]))))", "s", legend),
    ("Ответы 4xx / с", f"sum by(method,route,status)(rate({client}[2m]))", "reqps", legend+" · {{status}}"),
    ("Ответы 5xx / с", f"sum by(method,route,status)(rate({failures}[2m]))", "reqps", legend+" · {{status}}"),
    ("Запросы в минуту · по маршрутам", f"topk(10,sum by(method,route)(increase({requests}[1m])))", "short", legend),
])
for x, title, expr in [
    (0, "Метод, маршрут и код · с запуска процесса", requests),
    (12, "Метод и маршрут · оценка за выбранный период", f"round(sum by(method,route)(increase({requests}[$__range])))"),
]:
    panel(x,18,12,10,title,expr,kind="table",label=legend)
    p = panels[-1]
    p["targets"][0].update(instant=True, range=False, format="table")
    p["transformations"] = [dict(id="organize", options=dict(excludeByName={"Time":True, "__name__":True, "env":True, "job":True, "instance":True},
        renameByName=dict(route="Маршрут",method="Метод",status="HTTP",Value="Запросов")))]
    p["options"] = dict(showHeader=True,sortBy=[dict(displayName="Запросов",desc=True)])
    p["fieldConfig"]["defaults"]["decimals"] = 0

log = '{job="dealdo"} |= "$support" | json | service="backend" | route=~"$route" | method=~"$method"'
panel(0,28,24,10,"Ошибки запросов · поиск по коду обращения",log+' | status >= 400 | __error__=""',kind="logs")
panel(0,38,12,6,"Сообщения об ошибках JS · все страницы, 5 мин","increase(dealdo_browser_reports_total[5m])", label="JS")
panel(12,38,12,6,"Заполнено окно чтения логов · 1 означает возможные пропуски","dealdo_log_window_full")
panel(0,44,24,7,"5xx на маршруте · окно 5 мин, включая первую ошибку",
      'dealdo:route_5xx:5m{env="$env",' + filters + '} or vector(0)', label=legend)
save("api", "DealDo · Маршруты и ошибки API", "dealdo-http", "dealdo-dev", "Обзор сервера", [route, method, code])
