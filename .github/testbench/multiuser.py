"""Concurrency checks for Testbench's disposable local Momenta stack."""

import http.client
import json
import os
import re
import secrets
import select
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit
from uuid import UUID, uuid4

CASE_COUNT = 16


def local_settings(output):
    # Only accept the public anonymous key from this test stack, never a user-provided service key.
    values = dict(re.findall(r'^(API_URL|ANON_KEY)="([^"\n]+)"', output, re.MULTILINE))
    url = urlsplit(values.get("API_URL", ""))
    if (
        url.scheme != "http"
        or url.hostname not in ("127.0.0.1", "localhost")
        or not url.port
        or url.username
        or url.password
        or url.path not in ("", "/")
        or url.query
        or url.fragment
        or not values.get("ANON_KEY")
    ):
        raise ValueError("Yerel Supabase adresi doğrulanamadı.")
    return f"http://127.0.0.1:{url.port}", values["ANON_KEY"]


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


class Local:
    def __init__(self, root, cli):
        name = root.name
        require(
            re.fullmatch("tbdb[0-9a-f]{12}", name)
            and os.environ.get("DOCKER_HOST", "").startswith("unix://"),
            "Geçici yerel ortam gerekli",
        )
        settings = subprocess.check_output(
            [cli, "status", "-o", "env"],
            cwd=root,
            text=True,
            stderr=subprocess.DEVNULL,
            timeout=30,
        )
        url, self.anon = local_settings(settings)
        self.port = urlsplit(url).port
        mapping = subprocess.check_output(
            ["docker", "port", "supabase_kong_" + name, "8000/tcp"],
            text=True,
            timeout=10,
        )
        require(
            any(
                line in ("0.0.0.0:" + str(self.port), "127.0.0.1:" + str(self.port))
                for line in mapping.splitlines()
            ),
            "Yerel API eşleşmedi",
        )
        self.psql = [
            "docker",
            "exec",
            "-i",
            "supabase_db_" + name,
            "psql",
            "-XqAt",
            "-U",
            "postgres",
            "-d",
            "postgres",
            "-v",
            "ON_ERROR_STOP=1",
        ]
        self.tokens = {}
        self.ids = {}

    def sql(self, stmt):
        return subprocess.run(
            self.psql,
            input=stmt,
            text=True,
            capture_output=True,
            check=True,
            timeout=15,
        ).stdout.strip()

    def request(self, who, path, data=None):
        con = http.client.HTTPConnection("127.0.0.1", self.port, timeout=12)
        try:
            headers = {"apikey": self.anon, "Content-Type": "application/json"}
            if who:
                headers["Authorization"] = "Bearer " + self.tokens[who]
            con.request(
                "GET" if data is None else "POST",
                path,
                None if data is None else json.dumps(data),
                headers,
            )
            resp = con.getresponse()
            raw = resp.read()
            return resp.status, json.loads(raw) if raw else None
        finally:
            con.close()

    def login(self):
        for who in "abcd":
            code, data = self.request(
                None,
                "/auth/v1/signup",
                {
                    "email": uuid4().hex + "@example.com",
                    "password": secrets.token_urlsafe(26) + "4a!",
                },
            )
            require(
                code == 200 and data.get("access_token"),
                "Yerel oturum açılamadı · HTTP " + str(code),
            )
            self.tokens[who] = data["access_token"]
            self.ids[who] = str(UUID(data["user"]["id"]))
            require(
                self.request(who, "/auth/v1/user")[1]["id"] == self.ids[who],
                "Oturum eşleşmedi",
            )
        require(len(set(self.ids.values())) == 4, "Bağımsız hesaplar oluşturulamadı")

    def race(self, table, *requests):
        # Keep the target writes waiting until PostgreSQL sees every client.
        # A client-side timer alone cannot prove concurrent transactions.
        require(
            table
            in {
                "chat_groups",
                "chat_group_messages",
                "message_reactions",
                "poll_votes",
                "polls",
                "group_event_rsvps",
                "list_ratings",
                "lists",
                "follows",
                "follow_requests",
            },
            "Geçersiz tablo",
        )
        # These operations can lock a source row before writing. Queue both requests at entry.
        mode = (
            "EXCLUSIVE"
            if table in {"chat_groups", "lists", "chat_group_messages", "polls"}
            else "SHARE"
        )
        gate = f"""begin;
        set local lock_timeout='4s';
        set local statement_timeout='7s';
        lock table public.{table} in {mode} mode;
        \\echo ready
        do $$ declare until_time timestamptz := clock_timestamp()+interval '4 seconds';
        begin
          loop
            exit when (select count(distinct pid) from pg_locks
               where relation='public.{table}'::regclass and not granted
               and pg_backend_pid()=any(pg_blocking_pids(pid))) >= {len(requests)};
            if clock_timestamp()>until_time then raise exception 'overlap_missing'; end if;
            perform pg_sleep(0.01);
          end loop;
        end $$;
        commit;
        \\echo released
        """
        with subprocess.Popen(
            self.psql,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        ) as barrier:
            try:
                barrier.stdin.write(gate)
                barrier.stdin.flush()
                require(
                    select.select([barrier.stdout], [], [], 7)[0]
                    and barrier.stdout.readline().strip() == "ready",
                    "Başlangıç kilidi kurulamadı",
                )
                with ThreadPoolExecutor(max_workers=len(requests)) as pool:
                    tasks = [pool.submit(self.request, *args) for args in requests]
                    out, _ = barrier.communicate(timeout=10)
                    result = [future.result() for future in tasks]
                require(
                    barrier.returncode == 0 and "released" in out,
                    "Eşzamanlılık doğrulanamadı · HTTP " + str([s for s, _ in result]),
                )
                return result
            finally:
                if barrier.poll() is None:
                    barrier.kill()


def success(rows):
    require(
        all(200 <= code < 300 for code, _ in rows),
        "HTTP " + str([code for code, _ in rows]),
    )


def suite(db):
    db.login()
    a, b, c, d = (db.ids[x] for x in "abcd")
    chat, full, event, listing, media, duplicate = [str(uuid4()) for _ in range(6)]
    profiles = ",".join(f"('{v}','tb_{v[:8]}')" for v in db.ids.values())
    db.sql(f"""
    begin;
    insert into profiles(id,username) values {profiles} on conflict(id) do update set username=excluded.username;
    insert into age_checks(user_id,band,source) select id,'13+','self' from profiles
      where id in ('{a}','{b}','{c}','{d}') on conflict do nothing;
    insert into chat_groups(id,name,created_by) values ('{chat}','Akşam','{a}'),('{full}','Son yer','{a}');
    insert into chat_group_members(group_id,user_id,role) values
      ('{chat}','{a}','owner'),('{chat}','{b}','member'),('{chat}','{c}','member'),('{full}','{a}','owner');
    create temp table extras as select gen_random_uuid() as id from generate_series(1,48);
    insert into auth.users(id,email) select id,id::text||'@example.invalid' from extras;
    insert into profiles(id,username) select id,'tb_'||left(id::text,8) from extras on conflict(id) do nothing;
    insert into chat_group_members(group_id,user_id) select '{full}',id from extras;
    insert into group_events(id,group_id,created_by,title,starts_at)
     values ('{event}','{chat}','{a}','Akşam filmi',now()+interval '2 days');
    insert into media_items(id,type,title,genres,metadata) values ('{media}','music','Deneme','{{}}','{{}}');
    insert into lists(id,user_id,title,is_public) values ('{listing}','{a}','Yaz',true),('{duplicate}','{a}','Kış',true);
    insert into list_items(list_id,media_id,note) values ('{listing}','{media}','özel'),('{duplicate}','{media}','özel');
    commit;""")
    findings = []

    def case(title, fn):
        try:
            fn()
        except (
            ValueError,
            KeyError,
            TypeError,
            IndexError,
            RuntimeError,
            subprocess.SubprocessError,
            OSError,
            http.client.HTTPException,
        ) as exc:
            message = str(exc) if type(exc) is ValueError else type(exc).__name__
            findings.append([False, title + " · " + message[:140]])
        else:
            findings.append([True, title])

    def read(user, path):
        row = db.request(user, "/rest/v1/" + path)
        success([row])
        return row[1]

    def rpc(user, method, **kw):
        return user, "/rest/v1/rpc/" + method, kw

    def messages():
        rows = db.race(
            "chat_group_messages",
            *[
                (
                    u,
                    "/rest/v1/chat_group_messages",
                    {"group_id": chat, "sender_id": db.ids[u], "body": "tb-" + u},
                )
                for u in "abc"
            ],
        )
        success(rows)
        path = f"chat_group_messages?group_id=eq.{chat}&select=sender_id,body&body=like.tb-*"
        for user in "abcd":
            items = read(user, path)
            expected = (
                [] if user == "d" else sorted([(db.ids[u], "tb-" + u) for u in "abc"])
            )
            require(
                sorted((m["sender_id"], m["body"]) for m in items) == expected,
                "Mesaj sayısı, gönderen veya görünürlük farklı",
            )

    case(
        "Üç üye aynı anda mesaj yollar, grup dışındaki hesap mesajları göremez",
        messages,
    )

    def rsvp():
        rows = db.race(
            "group_event_rsvps",
            *[
                (
                    u,
                    "/rest/v1/group_event_rsvps",
                    {"event_id": event, "user_id": db.ids[u], "response": r},
                )
                for u, r in [("b", "yes"), ("c", "maybe")]
            ],
        )
        success(rows)
        items = read(
            "a", f"group_event_rsvps?event_id=eq.{event}&select=user_id,response"
        )
        require(
            len(items) == 3
            and {r["user_id"]: r["response"] for r in items}
            == {a: "yes", b: "yes", c: "maybe"},
            "Yanıtlar farklı",
        )

    case("Etkinlikte iki üyenin yanıtı ve kurucunun katılımı korunur", rsvp)

    def rate():
        rows = db.race(
            "list_ratings",
            *[
                rpc(u, "rate_list", p_list=listing, p_rating=n)
                for u, n in [("b", 7), ("c", 9)]
            ],
        )
        success(rows)
        for user, rating in [("b", 7), ("c", 9), ("a", None)]:
            result = read(user, f"list_ratings?list_id=eq.{listing}&select=rating")
            require(
                result == ([] if rating is None else [{"rating": rating}]),
                "Puan veya kişisel görünürlük farklı",
            )

    case("Aynı listeye farklı puan verenler yalnızca kendi puanını görür", rate)

    def copy():
        rows = db.race("lists", *[rpc(u, "copy_list", p_list=listing) for u in "bc"])
        success(rows)
        require(rows[0][1] != rows[1][1], "Aynı liste kimliği döndü")
        for user, (_, lid) in zip("bc", rows):
            require(
                read(user, f"lists?copied_from=eq.{listing}&select=id,is_public")
                == [{"id": lid, "is_public": False}],
                "Kopya gizliliği hatalı",
            )
            require(
                read(user, f"list_items?list_id=eq.{lid}&select=media_id,note")
                == [{"media_id": media, "note": None}],
                "İçerik veya özel not farklı",
            )

    case("İki kişi aynı listeyi özel notlar taşınmadan ayrı ayrı kopyalar", copy)

    def follows():
        success(
            db.race(
                "follows",
                rpc("b", "follow_user", p_target=c),
                rpc("c", "follow_user", p_target=b),
            )
        )
        require(
            db.sql(
                f"select count(*) from follows where (follower_id,following_id) in (('{b}','{c}'),('{c}','{b}'))"
            )
            == "2",
            "İki karşılıklı takip oluşmadı",
        )

    case("İki kullanıcı birbirini aynı anda takip eder", follows)

    def private_follow():
        success([db.request(*rpc("d", "set_private_account", p_private=True))])
        rows = db.race(
            "follow_requests", *[rpc(u, "follow_user", p_target=d) for u in "bc"]
        )
        require(rows == [(200, "requested"), (200, "requested")], "İstek durumu farklı")
        require(
            db.sql(f"select count(*) from follow_requests where target_id='{d}'")
            == "2",
            "Eksik takip isteği",
        )
        require(
            db.sql(f"select count(*) from follows where following_id='{d}'") == "0",
            "Onaysız takip",
        )

    case("Gizli hesaba eşzamanlı iki takip isteği onay bekler", private_follow)

    def decide():
        rows = db.race(
            "follow_requests",
            rpc("d", "respond_follow_request", p_requester=b, p_accept=True),
            rpc("d", "respond_follow_request", p_requester=c, p_accept=False),
        )
        success(rows)
        require(
            db.sql(f"select count(*) from follow_requests where target_id='{d}'") == "0"
            and db.sql(f"select follower_id from follows where following_id='{d}'")
            == b,
            "Takip kararları uyuşmuyor",
        )

    case("Biri kabul edilip diğeri reddedilen iki istek birbirini etkilemez", decide)

    def invite(g):
        row = db.request(*rpc("a", "group_invite_code", p_group=g))
        success([row])
        return rpc("d", "join_chat_group", p_code=row[1])

    def new_message():
        mid = str(uuid4())
        success(
            [
                db.request(
                    "a",
                    "/rest/v1/chat_group_messages",
                    {
                        "id": mid,
                        "group_id": chat,
                        "sender_id": a,
                        "body": "Film akşamı",
                    },
                )
            ]
        )
        return mid

    def react(user, mid, emoji):
        return rpc(user, "react_message", p_kind="group", p_id=mid, p_emoji=emoji)

    def reactions():
        mid = new_message()
        success(
            db.race("message_reactions", react("b", mid, "👍"), react("c", mid, "🔥"))
        )
        path = f"message_reactions?group_message_id=eq.{mid}&select=user_id,emoji"
        for user in "abcd":
            expected = [] if user == "d" else sorted([(b, "👍"), (c, "🔥")])
            require(
                sorted((r["user_id"], r["emoji"]) for r in read(user, path))
                == expected,
                "Tepki sahibi veya görünürlük farklı",
            )

    case("İki üyenin tepkisini yalnızca grup üyeleri görür", reactions)

    def change_reaction():
        mid = new_message()
        rows = db.race(
            "message_reactions", react("b", mid, "👍"), react("b", mid, "🔥")
        )
        success(rows)
        items = read(
            "a", f"message_reactions?group_message_id=eq.{mid}&select=id,user_id,emoji"
        )
        require(
            len(items) == 1
            and items[0]["id"] == rows[0][1] == rows[1][1]
            and items[0]["user_id"] == b
            and items[0]["emoji"] in ("👍", "🔥"),
            "Tek tepki ve ortak kayıt kimliği doğrulanamadı",
        )

    case("Aynı hesap iki farklı emoji gönderdiğinde tek tepki kalır", change_reaction)

    def delete_reaction():
        mid = new_message()
        success([db.request(*react("c", mid, "👍"))])
        deleted, added = db.race(
            "chat_group_messages",
            rpc("a", "delete_message", p_id=mid, p_group=True),
            react("b", mid, "🔥"),
        )
        success([deleted])
        code, body = added
        require(
            (code == 200 and isinstance(body, str) and bool(body))
            or (
                code == 400
                and isinstance(body, dict)
                and body.get("message") == "message_not_found"
            ),
            f"Beklenmeyen tepki yanıtı · HTTP {code}",
        )
        require(
            db.sql(
                f"select count(*) from chat_group_messages where id='{mid}' and deleted_at is not null"
            )
            == "1"
            and db.sql(
                f"select count(*) from message_reactions where target_id='{mid}'"
            )
            == "0",
            "Mesaj silinmedi veya tepki kaldı",
        )

    case(
        "Mesaj silinirken gelen tepki ve eski tepkiler silinen mesajda kalmaz",
        delete_reaction,
    )

    def new_poll():
        other = str(uuid4())
        poll = db.sql(f"""
          insert into media_items(id,type,title,genres,metadata)
          values ('{other}','music','İkinci seçenek','{{}}','{{}}');
          select create_poll('{a}', 'Hangisini dinleyelim?',
            array['{media}','{other}']::uuid[], 24, '{chat}', false, null)->>'id';
        """)
        return str(UUID(poll)), other

    def vote(user, poll, option):
        return rpc(user, "vote_poll", p_poll=poll, p_media=option)

    def cards(user, poll):
        row = db.request(*rpc(user, "poll_cards", p_polls=[poll], p_posts=[]))
        success([row])
        return row[1]

    def poll_votes():
        poll, other = new_poll()
        success(db.race("poll_votes", vote("b", poll, media), vote("c", poll, other)))
        require(cards("d", poll) == [], "Grup dışından anket göründü")
        for user, mine in [("a", None), ("b", media), ("c", other)]:
            result = cards(user, poll)
            require(
                len(result) == 1
                and result[0]["total"] == 2
                and result[0]["mine"] == mine
                and [(o["id"], o["votes"], o["voters"]) for o in result[0]["options"]]
                == [(media, 1, ["tb_" + b[:8]]), (other, 1, ["tb_" + c[:8]])],
                "Anket sonucu veya oy sahibi farklı",
            )

    case("Grup anketinde iki üyenin oyları doğru seçeneklere yazılır", poll_votes)

    def twin_vote():
        poll, other = new_poll()
        success(db.race("poll_votes", vote("b", poll, media), vote("b", poll, other)))
        result = cards("b", poll)
        require(
            len(result) == 1
            and result[0]["total"] == 1
            and result[0]["mine"] in (media, other)
            and result[0]["revealed"] is True
            and [(o["id"], o["votes"]) for o in result[0]["options"]]
            == [
                (option, int(option == result[0]["mine"])) for option in (media, other)
            ],
            "Aynı hesap için tek oy doğrulanamadı",
        )
        hidden = cards("c", poll)
        require(
            len(hidden) == 1
            and hidden[0]["revealed"] is False
            and [o["id"] for o in hidden[0]["options"]] == [media, other]
            and all(
                o["votes"] is None and o["voters"] == [] for o in hidden[0]["options"]
            ),
            "Oy vermeyen üye dağılımı gördü",
        )

    case("Aynı hesabın eşzamanlı iki farklı seçiminden tek oy sayılır", twin_vote)

    def closed_poll():
        poll, other = new_poll()
        success(
            [
                db.request(*vote("b", poll, media)),
                db.request(*rpc("a", "close_poll", p_poll=poll)),
            ]
        )
        rows = db.race("polls", vote("b", poll, None), vote("c", poll, other))
        require(
            all(
                code == 400
                and isinstance(body, dict)
                and body.get("message") == "Anket bitti"
                for code, body in rows
            ),
            "Kapalı anket yanıtı farklı",
        )
        result = cards("c", poll)
        require(
            len(result) == 1
            and result[0]["closed"] is True
            and result[0]["total"] == 1
            and [(o["id"], o["votes"]) for o in result[0]["options"]]
            == [(media, 1), (other, 0)],
            "Kapanan anketin sonucu değişti",
        )

    case("Kapalı ankette aynı anda oy geri çekme ve yeni oy reddedilir", closed_poll)

    def twin():
        request = invite(chat)
        rows = db.race("chat_groups", request, request)
        success(rows)
        require(
            all(x == chat for _, x in rows)
            and db.sql(
                f"select count(*) from chat_group_members where group_id='{chat}' and user_id='{d}'"
            )
            == "1",
            "Tek üyelik doğrulanamadı",
        )

    case("Aynı hesabın iki katılım isteği tek üyelik oluşturur", twin)

    def capacity():
        request = invite(full)
        rows = db.race("chat_groups", ("b", *request[1:]), ("c", *request[1:]))
        winners = [
            u for u, (code, val) in zip((b, c), rows) if code == 200 and val == full
        ]
        require(
            len(winners) == 1
            and sum(
                code == 400 and val.get("message") == "group_full" for code, val in rows
            )
            == 1,
            "Son koltuk yanıtları farklı",
        )
        require(
            db.sql(
                f"select count(*)||'/'||count(*) filter(where user_id='{winners[0]}') from chat_group_members where group_id='{full}'"
            )
            == "50/1",
            "Grup sayısı hatalı",
        )

    case(
        "49 kişilik grubun son yerine iki kişi başvurur, yalnızca biri katılır",
        capacity,
    )

    def retry_copy():
        req = rpc("d", "copy_list", p_list=duplicate)
        rows = db.race("lists", req, req)
        success(rows)
        count = db.sql(
            f"select count(*) from lists where copied_from='{duplicate}' and user_id='{d}'"
        )
        require(
            count == "1" and rows[0][1] == rows[1][1],
            f"Beklenen 1 kopya, oluşan {count}.",
        )

    case(
        "Aynı hesap iki kez eşzamanlı kopyalama istediğinde tek liste oluşur",
        retry_copy,
    )
    return findings


if __name__ == "__main__":
    rows = suite(Local(Path.cwd(), "supabase"))
    if len(sys.argv) == 2:
        Path(sys.argv[1]).write_text(json.dumps(rows))
    for passed, title in rows:
        print("PASS" if passed else "FAIL", title)
    if len(rows) != CASE_COUNT or not all(ok for ok, _ in rows):
        sys.exit(1)
    print(f"{len(rows)} concurrent scenarios passed")
