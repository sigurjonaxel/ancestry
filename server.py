import http.server
import socketserver
import json
import os
import sys
import re
import urllib.parse
import urllib.request
import cgi
import time
from collections import Counter
from dotenv import load_dotenv

# Load environment variables from .env
load_dotenv()
from db import init_db, get_db, get_person_details, save_suggestion
from ai_research import run_ai_research_for_person

PORT = 8000
CACHE_BUST = str(int(time.time()))  # Changes every server restart

# Ensure database is initialized
init_db()

class AncestryHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def send_json(self, data, status=200):
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.end_headers()
        self.wfile.write(json.dumps(data, ensure_ascii=False).encode('utf-8'))

    def send_error_response(self, code, message):
        self.send_json({"error": message, "status": code}, status=code)

    def serve_index_html(self):
        """Serve index.html with a live-injected cache-busting version tag."""
        index_path = os.path.join(os.path.dirname(__file__), 'index.html')
        try:
            with open(index_path, 'r', encoding='utf-8') as f:
                content = f.read()
            # Inject live cache-busting version
            import re
            content = re.sub(r'app\.js\?v=[^"]+', f'app.js?v={CACHE_BUST}', content)
            encoded = content.encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(encoded)))
            self.end_headers()
            self.wfile.write(encoded)
        except Exception as e:
            self.send_response(500)
            self.end_headers()

    def do_GET(self):
        parsed_url = urllib.parse.urlparse(self.path)
        path = parsed_url.path
        query = parsed_url.query

        if path == '/' or path == '/index.html':
            self.serve_index_html()
        elif path == '/api/trees':
            self.handle_get_trees()
        elif path == '/api/tree':
            self.handle_get_tree(query)
        elif path == '/api/person':
            self.handle_get_person(query)
        elif path == '/api/run_scraper':
            self.handle_run_scraper(query)
        elif path == '/api/tree_stats':
            self.handle_get_tree_stats(query)
        elif path == '/api/tree_graph':
            self.handle_get_tree_graph(query)
        elif path == '/api/notable_articles':
            self.handle_get_notable_articles(query)
        elif path == '/api/proxy_image':
            self.handle_proxy_image(query)
        elif path == '/api/person_history':
            self.handle_get_person_history(query)
        elif path == '/api/tree_snapshots':
            self.handle_get_tree_snapshots(query)
        else:
            super().do_GET()

    def do_POST(self):
        parsed_url = urllib.parse.urlparse(self.path)
        path = parsed_url.path
        query = parsed_url.query

        if path == '/api/upload_avatar':
            self.handle_upload_avatar(query)
        elif path == '/api/upload_gedcom':
            self.handle_upload_gedcom(query)
        elif path == '/api/confirm_suggestion':
            self.handle_confirm_suggestion(query)
        elif path == '/api/reject_suggestion':
            self.handle_reject_suggestion(query)
        elif path == '/api/add_media':
            self.handle_add_media(query)
        elif path == '/api/add_relation':
            self.handle_add_relation(query)
        elif path == '/api/save_settings':
            self.handle_save_settings(query)
        elif path == '/api/delete_source':
            self.handle_delete_source(query)
        elif path == '/api/set_profile_image':
            self.handle_set_profile_image(query)
        elif path == '/api/generate_bio':
            self.handle_generate_bio(query)
        elif path == '/api/upload_screenshot':
            self.handle_upload_screenshot(query)
        elif path == '/api/create_snapshot':
            self.handle_create_tree_snapshot(query)
        elif path == '/api/rollback_person':
            self.handle_rollback_person(query)
        elif path == '/api/update_person':
            self.handle_update_person(query)
        elif path == '/api/create_person':
            self.handle_create_person(query)
        elif path == '/api/delete_person':
            self.handle_delete_person(query)
        elif path == '/api/remove_relation':
            self.handle_remove_relation(query)
        elif path == '/api/add_source':
            self.handle_add_source(query)
        elif path == '/api/update_source':
            self.handle_update_source(query)
        else:
            self.send_error_response(404, "Endpoint not found.")

    def handle_generate_bio(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        person_id = params.get('person_id', [''])[0].replace('@', '')
        if not person_id:
            self.send_error_response(400, "Missing person_id")
            return

        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM people WHERE id = ? OR id = ?", (person_id, f"@{person_id}@"))
            p_row = cursor.fetchone()
            if not p_row:
                self.send_error_response(404, "Person not found")
                return
            person = dict(p_row)
            
            cursor.execute("SELECT * FROM sources WHERE person_id = ? ORDER BY created_at ASC", (person_id,))
            sources = [dict(r) for r in cursor.fetchall()]
            
            cursor.execute("""
                SELECT r.relation_type, p.name FROM relations r 
                JOIN people p ON p.id = r.related_id 
                WHERE r.person_id = ?
            """, (person_id,))
            rels = [dict(r) for r in cursor.fetchall()]

        context = f"Einstaklingur: {person.get('name')} (f. {person.get('birth_year','')}, d. {person.get('death_year') or 'lifandi'})\n"
        if rels:
            context += f"Fjölskyldutengsl: {', '.join([f'{r.get('relation_type')}: {r.get('name')}' for r in rels])}\n"
        context += "\nStaðfestar heimildir og gögn úr gagnagrunni:\n"
        for s in sources:
            context += f"- {s.get('title')}: {s.get('snippet')} (Tengill: {s.get('link','')})\n"

        prompt = f"""
        Þú ert íslenskur ættfræðingur. Skrifaðu hnitmiðaða, nákvæma og raunsæja samantekt á íslensku fyrir {person.get('name')} byggt eingöngu á raunverulegum gögnum.

        {context}

        STRÖNG FYRIRMÆLI:
        - Bannað er að búa til skáldskap, upplogna starfsferla, almennar lofræður eða gervilýsingar á áhugamálum (t.d. 'ábyrgðarkona', 'ræktunarkona', 'starfsævi' fyrir ungt fólk eða börn).
        - Ef lítið eða ekkert er vitað nema ættartengsl eða fæðingarár, haltu samantektinni stuttri og segðu aðeins frá staðreyndum (foreldrar, systkini, maki, börn og fæðingar-/dánarár).
        - Ef raunverulegar heimildir, minningargreinar, nám eða störf eru til staðar, dragðu þær skýrt og skipulega saman í örstuttum málsgreinum eða punktum.

        Uppsetning í Markdown:
        # {person.get('name')}
        ## 1. Yfirlit & Fjölskylda
        ## 2. Lífshlaup & Heimildir (aðeins ef gögn eru til staðar)
        ## 3. Tímalína (aðeins raunveruleg ártöl)
        """

        generated_bio = None
        api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
        if api_key:
            try:
                from google import genai
                client = genai.Client(api_key=api_key)
                for model_candidate in ['gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-3.5-flash-lite']:
                    try:
                        resp = client.models.generate_content(model=model_candidate, contents=prompt)
                        if resp and resp.text:
                            generated_bio = resp.text.strip()
                            break
                    except Exception as me:
                        print(f"[Bio Gen] Model {model_candidate} error: {me}")
            except Exception as e:
                print(f"[Bio Gen] General error: {e}")

        if not generated_bio:
            # Clean strict fallback template
            dates_str = f"f. {person.get('birth_year','óþekkt')}" + (f" - d. {person.get('death_year')}" if person.get('death_year') else '')
            lines = [f"# {person.get('name')}\n", f"## 1. Yfirlit & Fjölskylda\n{person.get('name')} ({dates_str}).\n"]
            if sources:
                lines.append("## 2. Staðfestar heimildir\n")
                for s in sources:
                    lines.append(f"- **{s.get('title')}**: {s.get('snippet','')}")
            generated_bio = "\n".join(lines)

        with get_db() as conn:
            conn.execute("UPDATE people SET notes = ? WHERE id = ? OR id = ?", (generated_bio, person_id, f"@{person_id}@"))
            conn.commit()

        details = get_person_details(person_id)
        self.send_json({"status": "ok", "message": "Samantekt endurgerð!", "bio": generated_bio, "details": details})

    def handle_delete_source(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        source_id = params.get('source_id', [''])[0]
        person_id = params.get('person_id', [''])[0]
        if not source_id:
            self.send_error_response(400, "Missing source_id")
            return
        with get_db() as conn:
            conn.execute("DELETE FROM sources WHERE id = ?", (source_id,))
            conn.commit()
        details = get_person_details(person_id)
        self.send_json({"status": "ok", "details": details})

    def handle_set_profile_image(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        person_id = params.get('person_id', [''])[0]
        image_path = params.get('image_path', [''])[0]
        if not person_id or not image_path:
            self.send_error_response(400, "Missing person_id or image_path")
            return
        clean_id = person_id.replace('@', '')
        with get_db() as conn:
            conn.execute("UPDATE people SET avatar_url = ?, avatar_verified = 1 WHERE id = ? OR id = ?", (image_path, clean_id, f"@{clean_id}@"))
            conn.commit()
        details = get_person_details(clean_id)
        self.send_json({"status": "ok", "details": details})


    def handle_get_notable_articles(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        tree_id = params.get('tree_id', ['sigurjon'])[0]
        
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT s.id, s.person_id, p.name, p.birth_year, p.death_year, s.title, s.snippet, s.link, s.image_url
                FROM sources s
                JOIN people p ON p.id = s.person_id
                WHERE (p.tree_id = ? OR ? = '')
                  AND s.title NOT LIKE 'Samantekt Tóta%'
                  AND s.title NOT LIKE 'Íslendingabók%'
                  AND s.title NOT LIKE '%Þjóðskrá%'
                  AND s.title NOT LIKE '%FamilySearch%'
                  AND s.title NOT LIKE '%Geni.com%'
                  AND s.title NOT LIKE '%geneanet%'
                  AND (s.title LIKE '📄 Skjöl Tóta%' OR length(trim(COALESCE(s.snippet, ''))) >= 24)
                  AND (s.title LIKE '📄 Skjöl Tóta%' OR s.title LIKE '%Tímarit%' OR s.title LIKE '%Mbl%' OR s.title LIKE '%Morgunblaðið%' OR s.title LIKE '%DV%' OR s.title LIKE '%Dagblaðið%' OR s.title LIKE '%Tíminn%' OR s.title LIKE '%Alþýðublaðið%' OR s.title LIKE '%Samvinnan%' OR s.title LIKE '%Réttur%' OR s.title LIKE '%Sjómannadagsblaðið%' OR s.title LIKE '%Fréttablaðið%' OR s.title LIKE '%Skemman%' OR s.title LIKE '%Heimaslóð%' OR s.title LIKE '%Ísmús%' OR s.title LIKE '%Goðasteinn%' OR (s.link IS NOT NULL AND trim(s.link) != ''))
                ORDER BY CASE WHEN s.title LIKE '📄 Skjöl Tóta%' THEN 0 ELSE 1 END, p.birth_year ASC, s.id ASC
            """, (tree_id, tree_id))
            rows = [dict(r) for r in cursor.fetchall()]
            for r in rows:
                r['is_pdf'] = str(r.get('title') or '').startswith('📄 Skjöl Tóta') or 'drive.google.com' in str(r.get('link') or '')
            
        self.send_json({"status": "ok", "articles": rows})


    def handle_get_tree_graph(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        tree_id = params.get('tree_id', params.get('tree', ['sigurjon']))[0]
        with get_db() as conn:
            cur = conn.cursor()
            if tree_id == 'all':
                people = [dict(r) for r in cur.execute(
                    "SELECT id, tree_id, name, sex, birth_year, death_year, birth_date, death_date, birth_place, death_place, avatar_url FROM people"
                ).fetchall()]
                relations = [dict(r) for r in cur.execute(
                    "SELECT tree_id, person_id, related_id, relation_type FROM relations"
                ).fetchall()]
            else:
                people = [dict(r) for r in cur.execute(
                    "SELECT id, tree_id, name, sex, birth_year, death_year, birth_date, death_date, birth_place, death_place, avatar_url FROM people WHERE tree_id = ?",
                    (tree_id,)
                ).fetchall()]
                relations = [dict(r) for r in cur.execute(
                    "SELECT tree_id, person_id, related_id, relation_type FROM relations WHERE tree_id = ?",
                    (tree_id,)
                ).fetchall()]
        self.send_json({"status": "ok", "tree_id": tree_id, "people": people, "relations": relations})

    def handle_get_tree_stats(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        tree_id = params.get('tree_id', ['sigurjon'])[0]
        
        with get_db() as conn:
            # row factory already set in db.py
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM people WHERE tree_id = ?", (tree_id,))
            people = [dict(r) for r in cursor.fetchall()]
            
            # Relations for families
            cursor.execute("""
                SELECT p.name, COUNT(r.related_id) as child_count
                FROM people p
                JOIN relations r ON r.person_id = p.id AND r.tree_id = p.tree_id
                WHERE r.relation_type = 'child' AND p.tree_id = ?
                GROUP BY p.id
                ORDER BY child_count DESC
                LIMIT 5
            """, (tree_id,))
            large_families = [dict(r) for r in cursor.fetchall()]

        total_people = len(people)
        males = sum(1 for p in people if p['sex'] == 'M')
        females = sum(1 for p in people if p['sex'] == 'F')

        birth_years = [int(p['birth_year']) for p in people if p.get('birth_year') and str(p['birth_year']).isdigit()]
        earliest_birth = min(birth_years) if birth_years else 0
        latest_birth = max(birth_years) if birth_years else 0

        # Lifespans
        lifespans = []
        for p in people:
            by, dy = p.get('birth_year'), p.get('death_year')
            if by and dy and str(by).isdigit() and str(dy).isdigit():
                age = int(dy) - int(by)
                if 0 <= age <= 115:
                    lifespans.append({"name": p['name'], "birth": int(by), "death": int(dy), "age": age})

        lifespans.sort(key=lambda x: x['age'], reverse=True)
        avg_lifespan = round(sum(x['age'] for x in lifespans) / len(lifespans), 1) if lifespans else 0
        adult_lifespans = [x for x in lifespans if x['age'] >= 15]
        avg_lifespan_adult = round(sum(x['age'] for x in adult_lifespans) / len(adult_lifespans), 1) if adult_lifespans else avg_lifespan
        adult_sorted = sorted(x['age'] for x in adult_lifespans)
        median_lifespan_adult = adult_sorted[len(adult_sorted) // 2] if adult_sorted else 0
        infant_deaths_under5 = sum(1 for x in lifespans if x['age'] < 5)

        from collections import Counter
        first_names_m = Counter()
        first_names_f = Counter()
        for p in people:
            parts = (p.get('name') or '').strip().split()
            if parts:
                fn = parts[0]
                if p.get('sex') == 'M': first_names_m[fn] += 1
                elif p.get('sex') == 'F': first_names_f[fn] += 1

        MONTH_NAMES_IS = {
            'janúar': 'Janúar', 'febrúar': 'Febrúar', 'mars': 'Mars', 'apríl': 'Apríl',
            'maí': 'Maí', 'júní': 'Júní', 'júlí': 'Júlí', 'ágúst': 'Ágúst',
            'september': 'September', 'október': 'Október', 'nóvember': 'Nóvember', 'desember': 'Desember',
            'january': 'Janúar', 'february': 'Febrúar', 'march': 'Mars', 'april': 'Apríl',
            'may': 'Maí', 'june': 'Júní', 'july': 'Júlí', 'august': 'Ágúst',
            'october': 'Október', 'november': 'Nóvember', 'december': 'Desember',
            'jan': 'Janúar', 'feb': 'Febrúar', 'mar': 'Mars', 'apr': 'Apríl',
            'jun': 'Júní', 'jul': 'Júlí', 'aug': 'Ágúst', 'sep': 'September',
            'oct': 'Október', 'nov': 'Nóvember', 'dec': 'Desember'
        }

        birth_months = Counter()
        death_months = Counter()
        birth_days = Counter()
        death_days = Counter()

        for p in people:
            bd = (p.get('birth_date') or '').strip().lower()
            dd = (p.get('death_date') or '').strip().lower()
            if bd:
                m = re.search(r'(\d{1,2})\.?\s+([a-záðéíóúýþæö]+)', bd)
                if m:
                    day = int(m.group(1))
                    m_str = m.group(2)
                    for k, std_m in MONTH_NAMES_IS.items():
                        if m_str.startswith(k):
                            birth_months[std_m] += 1
                            birth_days[f"{day}. {std_m}"] += 1
                            break
                else:
                    for k, std_m in MONTH_NAMES_IS.items():
                        if k in bd:
                            birth_months[std_m] += 1
                            break
            if dd:
                m = re.search(r'(\d{1,2})\.?\s+([a-záðéíóúýþæö]+)', dd)
                if m:
                    day = int(m.group(1))
                    m_str = m.group(2)
                    for k, std_m in MONTH_NAMES_IS.items():
                        if m_str.startswith(k):
                            death_months[std_m] += 1
                            death_days[f"{day}. {std_m}"] += 1
                            break
                else:
                    for k, std_m in MONTH_NAMES_IS.items():
                        if k in dd:
                            death_months[std_m] += 1
                            break

        # Format biggest families for frontend
        formatted_families = [
            {"parent_name": f.get('name') or f.get('parent_name'), "child_count": f.get('child_count', 0)}
            for f in large_families
        ]
        formatted_birth_days = [{"date": k, "count": v} for k, v in birth_days.most_common(5)]
        formatted_death_days = [{"date": k, "count": v} for k, v in death_days.most_common(5)]
        formatted_birth_months = [{"month": k, "count": v} for k, v in birth_months.most_common(4)]
        formatted_death_months = [{"month": k, "count": v} for k, v in death_months.most_common(4)]

        self.send_json({
            "status": "ok",
            "total_people": total_people,
            "males": males,
            "females": females,
            "earliest_birth": earliest_birth,
            "latest_birth": latest_birth,
            "span_years": latest_birth - earliest_birth,
            "avg_lifespan": avg_lifespan,
            "avg_lifespan_adult": avg_lifespan_adult,
            "median_lifespan_adult": median_lifespan_adult,
            "infant_deaths_under5": infant_deaths_under5,
            "lifespan_count": len(lifespans),
            "adult_lifespan_count": len(adult_lifespans),
            "oldest_people": lifespans[:5],
            "top_male_names": first_names_m.most_common(5),
            "top_female_names": first_names_f.most_common(5),
            "biggest_families": formatted_families,
            "top_birth_months": formatted_birth_months,
            "top_death_months": formatted_death_months,
            "top_birth_days": formatted_birth_days,
            "top_death_days": formatted_death_days
        })

    def handle_get_trees(self):
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM trees")
            trees = [dict(r) for r in cursor.fetchall()]
        self.send_json(trees)

    def handle_get_tree(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        tree_id = params.get('id', ['loa'])[0]
        
        with get_db() as conn:
            cursor = conn.cursor()
            # Only fetch fields needed for sidebar list — keeps payload small over tunnel
            cursor.execute("""
                SELECT id, tree_id, name, given_names, surname, birth_year, death_year, avatar_url
                FROM people WHERE tree_id = ?
            """, (tree_id,))
            people = [dict(r) for r in cursor.fetchall()]
            
        self.send_json({"id": tree_id, "people": people})

    def handle_get_person(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        person_id = params.get('id', [''])[0].replace('@', '')
        
        if not person_id:
            self.send_error_response(400, "Missing id parameter.")
            return
            
        details = get_person_details(person_id)
        self.send_json(details)

    def handle_run_scraper(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        person_id = params.get('id', [''])[0].replace('@', '')
        name = params.get('name', [''])[0]
        birth = params.get('birth', [''])[0]
        
        if not person_id or not name:
            self.send_error_response(400, "Missing id or name parameter.")
            return
            
        print(f"[API] Running Google AI Research for {name} ({person_id})...")
        res = run_ai_research_for_person(person_id, name, birth)
        
        # Return full updated details
        details = get_person_details(person_id)
        self.send_json({"result": res, "details": details})

    def handle_confirm_suggestion(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        sug_id = params.get('sug_id', [''])[0]
        person_id = params.get('id', [''])[0].replace('@', '')
        
        if not sug_id:
            self.send_error_response(400, "Missing sug_id parameter.")
            return

        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM ai_suggestions WHERE id = ?", (sug_id,))
            sug = cursor.fetchone()
            
            if not sug:
                self.send_error_response(404, "Suggestion not found.")
                return
                
            sug_dict = dict(sug)
            clean_id = sug_dict['person_id']
            
            # Update suggestion status to confirmed
            cursor.execute("UPDATE ai_suggestions SET status = 'confirmed' WHERE id = ?", (sug_id,))
            
            # If image, save it into Sögubók (sources gallery) WITHOUT overwriting the profile avatar!
            if sug_dict['type'] == 'image':
                img_path = sug_dict['local_path'] or sug_dict['image_url']
                cursor.execute("""
                    INSERT INTO sources (person_id, title, snippet, link, image_url)
                    VALUES (?, ?, ?, ?, ?)
                """, (clean_id, sug_dict['title'], sug_dict['description'], sug_dict['url'], img_path))
            else:
                cursor.execute("""
                    INSERT INTO sources (person_id, title, snippet, link, image_url)
                    VALUES (?, ?, ?, ?, ?)
                """, (clean_id, sug_dict['title'], sug_dict['description'], sug_dict['url'], sug_dict['image_url']))
                
            conn.commit()

        details = get_person_details(person_id)
        self.send_json({"status": "success", "message": "Uppástunga staðfest!", "details": details})

    def handle_reject_suggestion(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        sug_id = params.get('sug_id', [''])[0]
        person_id = params.get('id', [''])[0].replace('@', '')

        if not sug_id:
            self.send_error_response(400, "Missing sug_id parameter.")
            return

        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("UPDATE ai_suggestions SET status = 'rejected' WHERE id = ?", (sug_id,))
            conn.commit()

        details = get_person_details(person_id)
        self.send_json({"status": "success", "message": "Uppástungu hafnað.", "details": details})

    def handle_add_media(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        person_id = params.get('id', [''])[0].replace('@', '')
        url = params.get('url', [''])[0]
        is_profile = params.get('is_profile', ['false'])[0].lower() == 'true'

        if is_profile and url:
            with get_db() as conn:
                cursor = conn.cursor()
                cursor.execute("UPDATE people SET avatar_url = ? WHERE id = ? OR id = ?", (url, person_id, f"@{person_id}@"))
                conn.commit()

        details = get_person_details(person_id)
        self.send_json({"status": "success", "message": "Mynd vistuð!", "details": details})

    def read_json_body(self):
        try:
            length = int(self.headers.get('Content-Length', 0))
            if length <= 0:
                return {}
            raw = self.rfile.read(length)
            return json.loads(raw.decode('utf-8'))
        except Exception:
            return {}

    @staticmethod
    def _extract_year(date_str, explicit_year=''):
        y = str(explicit_year or '').strip()
        if y:
            return y
        m = re.search(r'\b(\d{4})\b', str(date_str or ''))
        return m.group(1) if m else ''

    @staticmethod
    def _split_name(full_name, given_names='', surname=''):
        full = str(full_name or '').strip()
        g = str(given_names or '').strip()
        s = str(surname or '').strip()
        if full and not g and not s:
            parts = full.split()
            if len(parts) > 1:
                g = ' '.join(parts[:-1])
                s = parts[-1]
            else:
                g = full
        elif not full:
            full = ' '.join([x for x in (g, s) if x]).strip()
        return full, g, s

    @staticmethod
    def _record_person_history(conn, person_row, change_type, summary):
        if not person_row:
            return
        try:
            cursor = conn.cursor()
            p_dict = dict(person_row)
            pid = p_dict['id']
            tid = p_dict.get('tree_id') or 'sigurjon'
            cursor.execute("SELECT MAX(version_num) as v FROM person_history WHERE person_id = ?", (pid,))
            row = cursor.fetchone()
            next_v = ((row['v'] if row and row['v'] else 0) + 1)
            snap = json.dumps({
                "name": p_dict.get("name"),
                "given_names": p_dict.get("given_names"),
                "surname": p_dict.get("surname"),
                "sex": p_dict.get("sex"),
                "birth_date": p_dict.get("birth_date"),
                "birth_year": p_dict.get("birth_year"),
                "birth_place": p_dict.get("birth_place"),
                "death_date": p_dict.get("death_date"),
                "death_year": p_dict.get("death_year"),
                "death_place": p_dict.get("death_place"),
                "descendant_count": p_dict.get("descendant_count"),
                "notes": p_dict.get("notes")
            }, ensure_ascii=False)
            cursor.execute("""
                INSERT INTO person_history (person_id, tree_id, version_num, change_type, change_summary, snapshot_data)
                VALUES (?, ?, ?, ?, ?, ?)
            """, (pid, tid, next_v, change_type, summary, snap))
        except Exception as e:
            print(f"History snapshot warning: {e}", file=sys.stderr)

    def handle_update_person(self, query_str):
        body = self.read_json_body()
        params = urllib.parse.parse_qs(query_str)
        person_id = str(body.get('id') or params.get('id', [''])[0]).replace('@', '').strip()
        if not person_id:
            self.send_error_response(400, "Vantar auðkenni persónu (id).")
            return

        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM people WHERE id = ? OR id = ?", (person_id, f"@{person_id}@"))
            existing = cursor.fetchone()
            if not existing:
                self.send_error_response(404, "Einstaklingur fannst ekki.")
                return

            real_id = existing['id']
            self._record_person_history(conn, existing, 'MANUAL_EDIT', 'Handvirk breyting í viðmóti')

            name_in = body.get('name', existing['name'])
            given_in = body.get('given_names', existing['given_names'] or '')
            surname_in = body.get('surname', existing['surname'] or '')
            full_name, given_names, surname = self._split_name(name_in, given_in, surname_in)
            if not full_name:
                self.send_error_response(400, "Nafn má ekki vera autt.")
                return

            sex = str(body.get('sex', existing['sex'] or '') or '').strip().upper()
            if sex not in ('M', 'F', 'U', ''):
                sex = existing['sex'] or ''

            birth_date = str(body.get('birth_date', existing['birth_date'] or '') or '').strip()
            if 'birth_year' in body:
                birth_year = self._extract_year(birth_date, body.get('birth_year'))
            elif birth_date != (existing['birth_date'] or '').strip():
                birth_year = self._extract_year(birth_date, '') or (existing['birth_year'] or '')
            else:
                birth_year = existing['birth_year'] or ''
            birth_place = str(body.get('birth_place', existing['birth_place'] or '') or '').strip()

            death_date = str(body.get('death_date', existing['death_date'] or '') or '').strip()
            if 'death_year' in body:
                death_year = self._extract_year(death_date, body.get('death_year'))
            elif death_date != (existing['death_date'] or '').strip():
                death_year = self._extract_year(death_date, '') or (existing['death_year'] or '')
            else:
                death_year = existing['death_year'] or ''
            death_place = str(body.get('death_place', existing['death_place'] or '') or '').strip()

            descendant_count = str(body.get('descendant_count', existing['descendant_count'] if 'descendant_count' in existing.keys() else '') or '').strip()
            notes = body.get('notes', existing['notes'] or '')
            if notes is None:
                notes = ''

            cursor.execute("""
                UPDATE people
                SET name = ?, given_names = ?, surname = ?, sex = ?,
                    birth_date = ?, birth_year = ?, birth_place = ?,
                    death_date = ?, death_year = ?, death_place = ?,
                    descendant_count = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            """, (
                full_name, given_names, surname, sex,
                birth_date, birth_year, birth_place,
                death_date, death_year, death_place,
                descendant_count or None, notes, real_id
            ))
            conn.commit()

        details = get_person_details(real_id)
        self.send_json({"status": "success", "message": f"Upplýsingar um {full_name} vistaðar!", "details": details})

    def handle_create_person(self, query_str):
        body = self.read_json_body()
        params = urllib.parse.parse_qs(query_str)
        tree_id = str(body.get('tree_id') or params.get('tree', ['sigurjon'])[0]).strip() or 'sigurjon'
        full_name, given_names, surname = self._split_name(
            body.get('name', ''), body.get('given_names', ''), body.get('surname', '')
        )
        if not full_name:
            self.send_error_response(400, "Nafn er nauðsynlegt.")
            return

        sex = str(body.get('sex', '') or '').strip().upper()
        if sex not in ('M', 'F', 'U', ''):
            sex = ''

        birth_date = str(body.get('birth_date', '') or '').strip()
        birth_year = self._extract_year(birth_date, body.get('birth_year', ''))
        birth_place = str(body.get('birth_place', '') or '').strip()

        death_date = str(body.get('death_date', '') or '').strip()
        death_year = self._extract_year(death_date, body.get('death_year', ''))
        death_place = str(body.get('death_place', '') or '').strip()
        descendant_count = str(body.get('descendant_count', '') or '').strip() or None
        notes = str(body.get('notes', '') or '')

        new_id = f"I_ADD_{int(time.time())}_{os.urandom(3).hex()}"
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                INSERT INTO people (
                    id, tree_id, name, given_names, surname, sex,
                    birth_date, birth_year, birth_place,
                    death_date, death_year, death_place,
                    descendant_count, notes
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                new_id, tree_id, full_name, given_names, surname, sex,
                birth_date, birth_year, birth_place,
                death_date, death_year, death_place,
                descendant_count, notes
            ))
            conn.commit()

        details = get_person_details(new_id)
        self.send_json({
            "status": "success",
            "message": f"{full_name} bætt við í ættartréð!",
            "person_id": new_id,
            "details": details
        })

    def handle_delete_person(self, query_str):
        body = self.read_json_body()
        params = urllib.parse.parse_qs(query_str)
        person_id = str(body.get('id') or params.get('id', [''])[0]).replace('@', '').strip()
        if not person_id:
            self.send_error_response(400, "Vantar auðkenni persónu (id).")
            return

        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT id, name, tree_id FROM people WHERE id = ? OR id = ?", (person_id, f"@{person_id}@"))
            row = cursor.fetchone()
            if not row:
                self.send_error_response(404, "Einstaklingur fannst ekki.")
                return
            real_id = row['id']
            name = row['name']
            tree_id = row['tree_id']
            cursor.execute("DELETE FROM relations WHERE person_id = ? OR related_id = ?", (real_id, real_id))
            cursor.execute("DELETE FROM sources WHERE person_id = ?", (real_id,))
            cursor.execute("DELETE FROM ai_suggestions WHERE person_id = ?", (real_id,))
            cursor.execute("DELETE FROM people WHERE id = ?", (real_id,))
            conn.commit()

        self.send_json({"status": "success", "message": f"{name} fjarlægð(ur) úr trénu.", "deleted_id": real_id, "tree_id": tree_id})

    def handle_add_relation(self, query_str):
        body = self.read_json_body()
        params = urllib.parse.parse_qs(query_str)
        person_id = str(body.get('person_id') or body.get('id') or params.get('id', [''])[0]).replace('@', '').strip()
        tree_id = str(body.get('tree_id') or params.get('tree', [''])[0]).strip()
        rel_type = str(body.get('relation_type') or body.get('type') or params.get('type', ['spouse'])[0]).strip().lower()
        related_id = str(body.get('related_id') or params.get('related_id', [''])[0]).replace('@', '').strip()
        rel_name = str(body.get('name') or params.get('name', [''])[0]).strip()

        if rel_type not in ('father', 'mother', 'spouse', 'child', 'sibling'):
            self.send_error_response(400, f"Ógild tegund tengsla: {rel_type}")
            return
        if not person_id:
            self.send_error_response(400, "Vantar auðkenni einstaklings.")
            return

        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM people WHERE id = ? OR id = ?", (person_id, f"@{person_id}@"))
            person = cursor.fetchone()
            if not person:
                self.send_error_response(404, "Einstaklingur fannst ekki.")
                return
            real_person_id = person['id']
            if not tree_id:
                tree_id = person['tree_id'] or 'sigurjon'

            created_new = False
            if related_id:
                if related_id == real_person_id:
                    self.send_error_response(400, "Ekki er hægt að tengja einstakling við sjálfan sig.")
                    return
                cursor.execute("SELECT * FROM people WHERE id = ? OR id = ?", (related_id, f"@{related_id}@"))
                rel_person = cursor.fetchone()
                if not rel_person:
                    self.send_error_response(404, "Ættingi fannst ekki í gagnagrunni.")
                    return
                real_rel_id = rel_person['id']
                rel_name = rel_person['name']
            else:
                if not rel_name:
                    self.send_error_response(400, "Vantar nafn á nýjum ættingja eða auðkenni núverandi einstaklings.")
                    return
                full_name, given_names, surname = self._split_name(
                    rel_name, body.get('given_names', ''), body.get('surname', '')
                )
                default_sex = 'M' if rel_type == 'father' else ('F' if rel_type == 'mother' else '')
                sex = str(body.get('sex') or default_sex).strip().upper()
                if sex not in ('M', 'F', 'U', ''):
                    sex = default_sex
                birth_date = str(body.get('birth_date', '') or '').strip()
                birth_year = self._extract_year(birth_date, body.get('birth_year', ''))
                birth_place = str(body.get('birth_place', '') or '').strip()
                death_date = str(body.get('death_date', '') or '').strip()
                death_year = self._extract_year(death_date, body.get('death_year', ''))
                death_place = str(body.get('death_place', '') or '').strip()
                notes = str(body.get('notes', '') or '')

                real_rel_id = f"I_ADD_{int(time.time())}_{os.urandom(3).hex()}"
                cursor.execute("""
                    INSERT INTO people (
                        id, tree_id, name, given_names, surname, sex,
                        birth_date, birth_year, birth_place,
                        death_date, death_year, death_place, notes
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    real_rel_id, tree_id, full_name, given_names, surname, sex,
                    birth_date, birth_year, birth_place,
                    death_date, death_year, death_place, notes
                ))
                rel_name = full_name
                created_new = True

            # For single-slot parent links (father/mother), remove previous link in that slot first
            if rel_type in ('father', 'mother'):
                cursor.execute(
                    "SELECT related_id FROM relations WHERE tree_id = ? AND person_id = ? AND relation_type = ?",
                    (tree_id, real_person_id, rel_type)
                )
                for old_row in cursor.fetchall():
                    old_pid = old_row['related_id']
                    if old_pid != real_rel_id:
                        cursor.execute(
                            "DELETE FROM relations WHERE tree_id = ? AND person_id = ? AND related_id = ? AND relation_type = ?",
                            (tree_id, real_person_id, old_pid, rel_type)
                        )
                        cursor.execute(
                            "DELETE FROM relations WHERE tree_id = ? AND person_id = ? AND related_id = ? AND relation_type = 'child'",
                            (tree_id, old_pid, real_person_id)
                        )

            # Determine reciprocal relation type
            if rel_type in ('father', 'mother'):
                inverse_type = 'child'
            elif rel_type == 'child':
                p_sex = (person['sex'] or '').upper()
                inverse_type = 'mother' if p_sex == 'F' else 'father'
            elif rel_type == 'spouse':
                inverse_type = 'spouse'
            else:
                inverse_type = 'sibling'

            cursor.execute("""
                INSERT OR IGNORE INTO relations (tree_id, person_id, related_id, relation_type)
                VALUES (?, ?, ?, ?)
            """, (tree_id, real_person_id, real_rel_id, rel_type))
            cursor.execute("""
                INSERT OR IGNORE INTO relations (tree_id, person_id, related_id, relation_type)
                VALUES (?, ?, ?, ?)
            """, (tree_id, real_rel_id, real_person_id, inverse_type))
            conn.commit()

        details = get_person_details(real_person_id)
        self.send_json({
            "status": "success",
            "message": f"Tengsl við {rel_name} vistuð!",
            "related_id": real_rel_id,
            "created_new": created_new,
            "details": details
        })

    def handle_remove_relation(self, query_str):
        body = self.read_json_body()
        params = urllib.parse.parse_qs(query_str)
        person_id = str(body.get('person_id') or params.get('person_id', [''])[0]).replace('@', '').strip()
        related_id = str(body.get('related_id') or params.get('related_id', [''])[0]).replace('@', '').strip()
        rel_type = str(body.get('relation_type') or params.get('relation_type', [''])[0]).strip().lower()

        if not person_id or not related_id:
            self.send_error_response(400, "Vantar person_id og related_id.")
            return

        with get_db() as conn:
            cursor = conn.cursor()
            if rel_type in ('father', 'mother'):
                cursor.execute("DELETE FROM relations WHERE person_id = ? AND related_id = ? AND relation_type = ?", (person_id, related_id, rel_type))
                cursor.execute("DELETE FROM relations WHERE person_id = ? AND related_id = ? AND relation_type = 'child'", (related_id, person_id))
            elif rel_type == 'child':
                cursor.execute("DELETE FROM relations WHERE person_id = ? AND related_id = ? AND relation_type = 'child'", (person_id, related_id))
                cursor.execute("DELETE FROM relations WHERE person_id = ? AND related_id = ? AND relation_type IN ('father', 'mother')", (related_id, person_id))
            elif rel_type in ('spouse', 'sibling'):
                cursor.execute("DELETE FROM relations WHERE person_id = ? AND related_id = ? AND relation_type = ?", (person_id, related_id, rel_type))
                cursor.execute("DELETE FROM relations WHERE person_id = ? AND related_id = ? AND relation_type = ?", (related_id, person_id, rel_type))
            else:
                cursor.execute("DELETE FROM relations WHERE (person_id = ? AND related_id = ?) OR (person_id = ? AND related_id = ?)", (person_id, related_id, related_id, person_id))
            conn.commit()

        details = get_person_details(person_id)
        self.send_json({"status": "success", "message": "Tengsl fjarlægð.", "details": details})

    def handle_add_source(self, query_str):
        body = self.read_json_body()
        person_id = str(body.get('person_id', '')).replace('@', '').strip()
        title = str(body.get('title', '')).strip()
        snippet = str(body.get('snippet', '')).strip()
        link = str(body.get('link', '')).strip()
        if not person_id or not title:
            self.send_error_response(400, "Vantar person_id og titil heimildar.")
            return

        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                INSERT INTO sources (person_id, title, snippet, link)
                VALUES (?, ?, ?, ?)
            """, (person_id, title, snippet, link or None))
            conn.commit()

        details = get_person_details(person_id)
        self.send_json({"status": "success", "message": "Heimild bætt við!", "details": details})

    def handle_update_source(self, query_str):
        body = self.read_json_body()
        source_id = body.get('source_id')
        person_id = str(body.get('person_id', '')).replace('@', '').strip()
        title = str(body.get('title', '')).strip()
        snippet = str(body.get('snippet', '')).strip()
        link = str(body.get('link', '')).strip()
        if not source_id or not title:
            self.send_error_response(400, "Vantar source_id og titil heimildar.")
            return

        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                UPDATE sources SET title = ?, snippet = ?, link = ?
                WHERE id = ?
            """, (title, snippet, link or None, source_id))
            conn.commit()

        details = get_person_details(person_id) if person_id else None
        self.send_json({"status": "success", "message": "Heimild uppfærð!", "details": details})

    def handle_upload_gedcom(self, query_str):
        form = cgi.FieldStorage(
            fp=self.rfile,
            headers=self.headers,
            environ={'REQUEST_METHOD': 'POST', 'CONTENT_TYPE': self.headers['Content-Type']}
        )
        
        if 'gedcom' not in form:
            self.send_error_response(400, "No GEDCOM file provided.")
            return

        fileitem = form['gedcom']
        if not fileitem.filename:
            self.send_error_response(400, "No filename provided.")
            return

        content = fileitem.file.read().decode('utf-8', errors='ignore')
        tree_name = fileitem.filename.replace('.ged', '')
        tree_id = re.sub(r'[^a-zA-Z0-9_]', '_', tree_name).lower()

        lines = content.splitlines()
        current_indi = None
        indi_data = {}
        last_event = None
        people_count = 0

        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("INSERT OR REPLACE INTO trees (id, filename, name) VALUES (?, ?, ?)",
                           (tree_id, fileitem.filename, tree_name))

            for line in lines:
                line = line.strip()
                if not line:
                    continue
                parts = line.split(' ', 2)
                level = parts[0]
                tag = parts[1]
                val = parts[2] if len(parts) > 2 else ''

                if len(parts) > 2 and parts[2] == 'INDI':
                    if current_indi and indi_data:
                        b_date = indi_data.get('birth_date', '')
                        d_date = indi_data.get('death_date', '')
                        b_year = re.search(r'\b(1\d{3}|20\d{2})\b', b_date).group(1) if re.search(r'\b(1\d{3}|20\d{2})\b', b_date) else ''
                        d_year = re.search(r'\b(1\d{3}|20\d{2})\b', d_date).group(1) if re.search(r'\b(1\d{3}|20\d{2})\b', d_date) else ''
                        cursor.execute("""
                            INSERT OR REPLACE INTO people (id, tree_id, name, sex, birth_date, birth_year, death_date, death_year)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """, (current_indi, tree_id, indi_data.get('name', ''), indi_data.get('sex', ''), b_date, b_year, d_date, d_year))
                        people_count += 1

                    current_indi = parts[1].replace('@', '')
                    indi_data = {'name': '', 'birth_date': '', 'death_date': '', 'sex': ''}
                    last_event = None
                elif current_indi:
                    if tag == 'NAME':
                        indi_data['name'] = val.replace('/', '').strip()
                    elif tag == 'SEX':
                        indi_data['sex'] = val
                    elif tag == 'BIRT':
                        last_event = 'BIRT'
                    elif tag == 'DEAT':
                        last_event = 'DEAT'
                    elif tag == 'DATE':
                        if last_event == 'BIRT':
                            indi_data['birth_date'] = val
                            last_event = None
                        elif last_event == 'DEAT':
                            indi_data['death_date'] = val
                            last_event = None

            if current_indi and indi_data:
                b_date = indi_data.get('birth_date', '')
                d_date = indi_data.get('death_date', '')
                b_year = re.search(r'\b(1\d{3}|20\d{2})\b', b_date).group(1) if re.search(r'\b(1\d{3}|20\d{2})\b', b_date) else ''
                d_year = re.search(r'\b(1\d{3}|20\d{2})\b', d_date).group(1) if re.search(r'\b(1\d{3}|20\d{2})\b', d_date) else ''
                cursor.execute("""
                    INSERT OR REPLACE INTO people (id, tree_id, name, sex, birth_date, birth_year, death_date, death_year)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, (current_indi, tree_id, indi_data.get('name', ''), indi_data.get('sex', ''), b_date, b_year, d_date, d_year))
                people_count += 1

            conn.commit()

        self.send_json({"status": "success", "message": f"Flutt inn {people_count} færslur í {tree_name}!", "tree_id": tree_id})


    def handle_upload_screenshot(self, query_str):
        try:
            form = cgi.FieldStorage(
                fp=self.rfile,
                headers=self.headers,
                environ={'REQUEST_METHOD': 'POST', 'CONTENT_TYPE': self.headers['Content-Type']}
            )
            
            tree_id = form.getvalue('tree_id', 'sigurjon')
            user_note = form.getvalue('user_note', '')
            
            shots_dir = os.path.join(os.path.dirname(__file__), "images", "screenshots")
            os.makedirs(shots_dir, exist_ok=True)
            
            saved_paths = []
            if 'screenshot' in form:
                fileitem = form['screenshot']
                if getattr(fileitem, 'filename', None):
                    import time
                    ts = int(time.time() * 1000)
                    ext = fileitem.filename.rsplit('.', 1)[-1].lower() if '.' in fileitem.filename else 'png'
                    filename = f"feedback_{tree_id}_{ts}.{ext}"
                    filepath = os.path.join(shots_dir, filename)
                    with open(filepath, 'wb') as f:
                        f.write(fileitem.file.read())
                    saved_paths.append(filepath)
                    # Also keep latest for quick access
                    with open(os.path.join(shots_dir, f"mobile_screenshot_latest.{ext}"), 'wb') as f:
                        f.write(open(filepath, 'rb').read())

            person_id = form.getvalue('person_id', '')
            
            # Save into database and issues.md
            try:
                import datetime
                dt_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
                with get_db() as conn:
                    conn.execute("""
                        INSERT INTO feedback_issues (tree_id, person_id, user_note, screenshot_paths, status)
                        VALUES (?, ?, ?, ?, 'open')
                    """, (tree_id, person_id, user_note, json.dumps(saved_paths)))
                    conn.commit()

                # Also append to issues.md so it is tracked as a project issue
                issues_file = os.path.join(os.path.dirname(__file__), "issues.md")
                issue_entry = f"\n### 💡 Ábending: {user_note[:40] if user_note else 'Skjáskot'} ({tree_id}) — {dt_str}\n"
                issue_entry += f"* **Tré:** {tree_id}\n"
                if person_id:
                    issue_entry += f"* **Einstaklingur:** `{person_id}`\n"
                if user_note:
                    issue_entry += f"* **Lýsing:** {user_note}\n"
                if saved_paths:
                    issue_entry += f"* **Skjáskot:** {', '.join([os.path.basename(p) for p in saved_paths])}\n"
                issue_entry += f"* **Staða:** Opin / Í bið\n"
                
                with open(issues_file, "a", encoding="utf-8") as f:
                    f.write(issue_entry)
                print(f"📝 [ISSUES.MD] Bætt við nýju verkefni í issues.md")
            except Exception as ex:
                print(f"⚠️ Villa við að skrá issue í db/markdown: {ex}")

            if user_note:
                note_file = os.path.join(shots_dir, "latest_user_note.txt")
                with open(note_file, "w", encoding="utf-8") as f:
                    f.write(f"Tree: {tree_id}\nNote: {user_note}\n")
                print(f"💡 [ÁBENDING] Skráð ábending fyrir {tree_id}: {user_note}")

            print(f"📸 [ÁBENDING] Móttekin ábending/skjáskot fyrir tré '{tree_id}': {saved_paths or 'Aðeins texti'}")
            self.send_json({"status": "success", "message": "Ábending og skjáskot móttekin!", "paths": saved_paths, "tree_id": tree_id})
        except Exception as e:
            print(f"❌ Feedback upload error: {e}")
            self.send_error_response(500, f"Error saving feedback: {str(e)}")

    def handle_upload_avatar(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        person_id = params.get('id', [''])[0].replace('@', '')
        
        form = cgi.FieldStorage(
            fp=self.rfile,
            headers=self.headers,
            environ={'REQUEST_METHOD': 'POST', 'CONTENT_TYPE': self.headers['Content-Type']}
        )
        
        if 'avatar' not in form:
            self.send_error_response(400, "No avatar file provided.")
            return

        fileitem = form['avatar']
        if not fileitem.filename:
            self.send_error_response(400, "No filename in upload.")
            return

        cache_dir = os.path.join(os.path.dirname(__file__), "images", "cache")
        os.makedirs(cache_dir, exist_ok=True)
        
        ext = fileitem.filename.rsplit('.', 1)[-1].lower() if '.' in fileitem.filename else 'jpg'
        filename = f"{person_id}_uploaded.{ext}"
        filepath = os.path.join(cache_dir, filename)
        rel_path = f"images/cache/{filename}"

        with open(filepath, 'wb') as f:
            f.write(fileitem.file.read())

        docs_cache_dir = os.path.join(os.path.dirname(__file__), "docs", "images", "cache")
        os.makedirs(docs_cache_dir, exist_ok=True)
        try:
            import shutil
            shutil.copyfile(filepath, os.path.join(docs_cache_dir, filename))
        except Exception as e:
            print("Could not copy to docs cache:", e)

        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("UPDATE people SET avatar_url = ?, avatar_verified = 1 WHERE id = ? OR id = ?", (rel_path, person_id, f"@{person_id}@"))
            conn.commit()

        details = get_person_details(person_id)
        self.send_json({"status": "success", "message": "Prófílmynd uppfærð!", "details": details})

    def handle_save_settings(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        key = params.get('key', [''])[0].strip()
        cx = params.get('cx', [''])[0].strip()

        if key:
            os.environ["GEMINI_API_KEY"] = key
            env_file = os.path.join(os.path.dirname(__file__), ".env")
            with open(env_file, "w", encoding="utf-8") as f:
                f.write(f"GEMINI_API_KEY={key}\n")
                if cx:
                    f.write(f"GOOGLE_CSE_CX={cx}\n")

        self.send_json({"status": "success", "message": "Stillingar vistaðar!"})

    def handle_proxy_image(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        raw_url = params.get('url', [''])[0]
        if not raw_url:
            self.send_error_response(400, "Missing url parameter.")
            return

        if raw_url.startswith('images/'):
            local_path = os.path.join(os.path.dirname(__file__), raw_url)
            if os.path.exists(local_path):
                ext = local_path.rsplit('.', 1)[-1].lower()
                content_type = {'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'png': 'image/png', 'webp': 'image/webp'}.get(ext, 'image/jpeg')
                with open(local_path, 'rb') as f:
                    data = f.read()
                self.send_response(200)
                self.send_header("Content-Type", content_type)
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "public, max-age=3600")
                self.end_headers()
                self.wfile.write(data)
                return

        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36"
        }
        try:
            req = urllib.request.Request(raw_url, headers=headers)
            with urllib.request.urlopen(req, timeout=10) as response:
                data = response.read()
                content_type = response.headers.get("Content-Type", "image/jpeg")
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "public, max-age=3600")
            self.end_headers()
            self.wfile.write(data)
        except Exception as e:
            self.send_error_response(502, f"Could not fetch image: {str(e)}")

    def handle_get_person_history(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        person_id = params.get('person_id', [''])[0].replace('@', '')
        tree_id = params.get('tree_id', [''])[0]
        if not person_id:
            self.send_error_response(400, "Missing person_id")
            return
            
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT id, person_id, tree_id, version_num, changed_at, change_type, change_summary, snapshot_data
                FROM person_history
                WHERE person_id = ? OR person_id = ?
                ORDER BY version_num DESC
            """, (person_id, f"@{person_id}@"))
            rows = [dict(r) for r in cursor.fetchall()]
            
        self.send_json({"status": "ok", "history": rows})

    def handle_get_tree_snapshots(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        tree_id = params.get('tree_id', ['loa'])[0]
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT id, tree_id, tag, created_at, description, total_people, total_sources
                FROM tree_snapshots
                WHERE tree_id = ?
                ORDER BY id DESC
            """, (tree_id,))
            rows = [dict(r) for r in cursor.fetchall()]
        self.send_json({"status": "ok", "snapshots": rows})

    def handle_create_tree_snapshot(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        tree_id = params.get('tree_id', ['loa'])[0]
        tag = params.get('tag', ['v-snapshot'])[0]
        desc = params.get('description', ['Sjálfvirkt snapshot'])[0]
        
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT COUNT(*) as c FROM people WHERE tree_id = ?", (tree_id,))
            p_count = cursor.fetchone()['c']
            cursor.execute("SELECT COUNT(*) as sc FROM sources s JOIN people p ON p.id = s.person_id WHERE p.tree_id = ?", (tree_id,))
            s_count = cursor.fetchone()['sc']
            
            cursor.execute("SELECT * FROM people WHERE tree_id = ?", (tree_id,))
            p_data = [dict(r) for r in cursor.fetchall()]
            cursor.execute("SELECT * FROM relations WHERE tree_id = ?", (tree_id,))
            r_data = [dict(r) for r in cursor.fetchall()]
            
            payload = json.dumps({"people": p_data, "relations": r_data})
            cursor.execute("""
                INSERT INTO tree_snapshots (tree_id, tag, description, total_people, total_sources, tree_payload_json)
                VALUES (?, ?, ?, ?, ?, ?)
            """, (tree_id, tag, desc, p_count, s_count, payload))
            conn.commit()
            
        self.send_json({"status": "ok", "message": f"Snapshot {tag} vistað!"})

    def handle_rollback_person(self, query_str):
        params = urllib.parse.parse_qs(query_str)
        history_id = params.get('history_id', [''])[0]
        if not history_id:
            self.send_error_response(400, "Missing history_id")
            return
            
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM person_history WHERE id = ?", (history_id,))
            row = cursor.fetchone()
            if not row:
                self.send_error_response(404, "History version not found")
                return
            h_data = dict(row)
            snap = json.loads(h_data['snapshot_data'])
            
            # Rollback person data
            cursor.execute("""
                UPDATE people 
                SET name = ?, birth_date = ?, birth_year = ?, death_date = ?, death_year = ?, birth_place = ?, notes = ?
                WHERE id = ?
            """, (snap.get('name'), snap.get('birth_date'), snap.get('birth_year'), snap.get('death_date'), snap.get('death_year'), snap.get('birth_place'), snap.get('notes'), h_data['person_id']))
            
            # Record rollback in history
            cursor.execute("SELECT MAX(version_num) as v FROM person_history WHERE person_id = ?", (h_data['person_id'],))
            next_v = (cursor.fetchone()['v'] or 1) + 1
            cursor.execute("""
                INSERT INTO person_history (person_id, tree_id, version_num, change_type, change_summary, snapshot_data)
                VALUES (?, ?, ?, 'ROLLBACK', ?, ?)
            """, (h_data['person_id'], h_data['tree_id'], next_v, f"Endurheimt útgáfa {h_data['version_num']} ({h_data['change_summary']})", h_data['snapshot_data']))
            
            conn.commit()
            
        details = get_person_details(h_data['person_id'])
        self.send_json({"status": "ok", "message": "Útgáfa endurheimt!", "details": details})

class ReusableTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True  # Kill threads when server exits
    def server_bind(self):
        import socket
        self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        if hasattr(socket, 'SO_REUSEPORT'):
            try:
                self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)
            except Exception:
                pass
        super().server_bind()

def run_server():
    ports_to_try = [8000, 8080, 8081, 5000]
    httpd = None
    active_port = None

    for p in ports_to_try:
        try:
            server_address = ('0.0.0.0', p)
            httpd = ReusableTCPServer(server_address, AncestryHandler)
            active_port = p
            break
        except OSError:
            continue

    if not httpd:
        print("ERROR: Could not bind to any port.")
        sys.exit(1)

    print(f"==================================================")
    print(f"  Saga Ancestry Server Running on http://localhost:{active_port}")
    print(f"  Network access: http://127.0.0.1:{active_port}")
    print(f"  SQLite Database Connected: ancestry.db")
    print(f"==================================================")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nServer shutting down gracefully.")
        httpd.server_close()



if __name__ == '__main__':
    run_server()


