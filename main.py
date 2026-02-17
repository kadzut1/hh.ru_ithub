from fastapi import FastAPI, Depends, UploadFile, File, HTTPException, Query, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
from sentence_transformers import SentenceTransformer
from sklearn.cluster import KMeans
import numpy as np
import pandas as pd
import re
from datetime import datetime
import io
import PyPDF2
import os
from pathlib import Path
import logging
import traceback

# =========================
# CONFIG
# =========================
DB_URL = (
    "postgresql+psycopg2://sql_alchemist:"
    "BDINFO"
)

# Настройка логирования
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# Создаем engine с правильными параметрами для стабильного соединения
engine = create_engine(
    DB_URL,
    connect_args={"options": "-csearch_path=BD"},
    pool_size=5,
    max_overflow=10,
    pool_timeout=30,
    pool_pre_ping=True,
    pool_recycle=3600
)
SessionLocal = sessionmaker(bind=engine)

app = FastAPI(title="Job Recommendation API")

# =========================
# CORS
# =========================
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# =========================
# STATIC FILES
# =========================
static_dir = Path("static")
static_dir.mkdir(exist_ok=True)

# Создаем папки для CSS и JS
css_dir = static_dir / "css"
css_dir.mkdir(exist_ok=True)
js_dir = static_dir / "js"
js_dir.mkdir(exist_ok=True)

app.mount("/static", StaticFiles(directory="static"), name="static")

# =========================
# MODEL
# =========================
try:
    model = SentenceTransformer("paraphrase-multilingual-MiniLM-L12-v2")
    logger.info("✅ Model loaded successfully")
except Exception as e:
    logger.error(f"❌ Error loading model: {e}")
    model = None


# =========================
# UTILS
# =========================
def clean_text(text: str) -> str:
    if not text:
        return ""
    text = str(text).lower()
    text = re.sub(r"[^a-zа-я0-9+#]", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def get_db():
    db = SessionLocal()
    try:
        yield db
    except Exception as e:
        logger.error(f"Database error: {e}")
        db.rollback()
        raise  # ВАЖНО: пробрасываем исключение
    finally:
        db.close()


def build_user_embedding(text_data: str) -> list:
    if model is None:
        return []
    try:
        return model.encode([text_data], normalize_embeddings=True)[0].tolist()
    except Exception as e:
        logger.error(f"Error building embedding: {e}")
        return []


def cosine_similarity(a, b):
    """Возвращает массив схожестей между вектором a и матрицей b"""
    try:
        a = np.array(a)
        b = np.array(b)

        if len(a.shape) == 1 and len(b.shape) == 2:
            a_norm = np.linalg.norm(a)
            b_norm = np.linalg.norm(b, axis=1)
            similarities = np.dot(b, a) / (b_norm * a_norm + 1e-8)
            return similarities
        elif len(a.shape) == 1 and len(b.shape) == 1:
            return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-8))
        else:
            return 0.0
    except Exception as e:
        logger.error(f"Error in cosine_similarity: {e}")
        return 0.0


def explain(user_text: str, vacancy_title: str, salary_ok: bool) -> list:
    reasons = []
    if salary_ok:
        reasons.append("зарплата соответствует ожиданиям")
    if any(word in vacancy_title.lower() for word in user_text.split()):
        reasons.append("похожий стек технологий")
    return reasons


def safe_float_convert(value):
    """Безопасное преобразование в float для JSON"""
    if value is None:
        return None
    try:
        val = float(value)
        if np.isnan(val) or np.isinf(val):
            return None
        return val
    except:
        return None


def prepare_for_json(data):
    """Рекурсивно подготавливает данные для JSON сериализации"""
    if isinstance(data, dict):
        return {key: prepare_for_json(value) for key, value in data.items()}
    elif isinstance(data, list):
        return [prepare_for_json(item) for item in data]
    elif isinstance(data, datetime):
        return data.isoformat()
    elif isinstance(data, float) and (np.isnan(data) or np.isinf(data)):
        return None
    elif hasattr(data, '_mapping'):  # для Row объектов SQLAlchemy
        return prepare_for_json(dict(data._mapping))
    else:
        return data


# =========================
# ROOT ENDPOINT
# =========================
@app.get("/")
async def root():
    index_path = static_dir / "index.html"
    if not index_path.exists():
        # Создаем простой index.html если его нет
        with open(index_path, "w", encoding="utf-8") as f:
            f.write("""<!DOCTYPE html>
<html>
<head>
    <title>Job Recommendation API</title>
</head>
<body>
    <h1>Job Recommendation API</h1>
    <p>API is running. Please upload frontend files.</p>
</body>
</html>""")
    return FileResponse(str(index_path))


# =========================
# VACANCIES LIST
# =========================
@app.get("/vacancies")
async def get_vacancies(db=Depends(get_db)):
    try:
        result = db.execute(text("""
            SELECT v.id, v.title, v.city,
                   v.salary_from, v.salary_to,
                   v.url,
                   COALESCE(c.name, 'Компания не указана') as company,
                   COALESCE(vt.description, '') as description,
                   v.published_at
            FROM vacancies v
            LEFT JOIN companies c ON c.id = v.company_id
            LEFT JOIN vacancy_texts vt ON vt.vacancy_id = v.id
            WHERE v.is_active = true
            ORDER BY v.published_at DESC
            LIMIT 50
        """)).fetchall()

        vacancies = []
        for r in result:
            vac = prepare_for_json(dict(r._mapping))
            for key in ['salary_from', 'salary_to']:
                if key in vac:
                    vac[key] = safe_float_convert(vac[key])
            vacancies.append(vac)

        return JSONResponse(content=vacancies)
    except Exception as e:
        logger.error(f"Error in get_vacancies: {traceback.format_exc()}")
        raise HTTPException(status_code=500, detail=str(e))


# =========================
# RECOMMENDATIONS (DB)
# =========================
def rerank(vacancies, desired_salary):
    now = datetime.utcnow()
    for v in vacancies:
        salary_score = 0
        if desired_salary and v.get("salary_from"):
            try:
                salary_from = float(v["salary_from"])
                desired = float(desired_salary)
                if salary_from > 0 and desired > 0:
                    salary_score = min(salary_from / desired, 1)
            except:
                salary_score = 0

        days_old = 30
        if v.get("published_at"):
            try:
                if isinstance(v["published_at"], str):
                    pub_date = datetime.fromisoformat(v["published_at"])
                else:
                    pub_date = v["published_at"]
                days_old = (now - pub_date).days
            except:
                days_old = 30
        freshness = 1 / (1 + max(days_old, 0))

        v["final_score"] = 0.7 * v["semantic_score"] + 0.2 * salary_score + 0.1 * freshness
    return sorted(vacancies, key=lambda x: x["final_score"], reverse=True)[:20]


@app.get("/vacancies/recommended")
async def recommended(user_id: int = Query(..., description="ID пользователя"), db=Depends(get_db)):
    try:
        user = db.execute(text("""
            SELECT u.embedding, up.desired_salary, up.about
            FROM users u
            LEFT JOIN user_profiles up ON u.id = up.user_id
            WHERE u.id = :uid
        """), {"uid": user_id}).first()

        if not user or user.embedding is None:
            return await get_vacancies(db)

        user_embedding = user.embedding
        desired_salary = user.desired_salary
        user_about = user.about or ""

        rows = db.execute(text("""
            SELECT v.id, v.title, v.city,
                   v.salary_from, v.salary_to, v.url,
                   COALESCE(c.name, 'Компания не указана') as company,
                   COALESCE(vt.description, '') as description,
                   v.published_at, v.embedding
            FROM vacancies v
            LEFT JOIN companies c ON c.id = v.company_id
            LEFT JOIN vacancy_texts vt ON vt.vacancy_id = v.id
            WHERE v.is_active = true
        """)).fetchall()

        vacancies = []
        for r in rows:
            vac = prepare_for_json(dict(r._mapping))
            vac_emb = vac.get("embedding")
            if vac_emb:
                vac["semantic_score"] = float(cosine_similarity(user_embedding, vac_emb))
            else:
                vac["semantic_score"] = 0.0
            vac["salary"] = f"{vac.get('salary_from') or 'По договорённости'}"

            for key in ['salary_from', 'salary_to', 'semantic_score']:
                if key in vac:
                    vac[key] = safe_float_convert(vac[key])
            vacancies.append(vac)

        ranked = rerank(vacancies, desired_salary)

        for v in ranked:
            v["explanation"] = explain(
                user_about,
                v["title"],
                v.get("salary_from") and desired_salary and float(v.get("salary_from")) >= float(desired_salary)
            )

        return JSONResponse(content=prepare_for_json(ranked))
    except Exception as e:
        logger.error(f"Error in recommended: {traceback.format_exc()}")
        raise HTTPException(status_code=500, detail=str(e))


# =========================
# RECOMMENDATIONS (PICKLE)
# =========================
try:
    if os.path.exists("vacancies.pkl") and os.path.exists("vacancy_embeddings.npy"):
        df_pickle = pd.read_pickle("vacancies.pkl")
        embeddings_pickle = np.load("vacancy_embeddings.npy")
        logger.info(f"✅ Pickle files loaded: {len(df_pickle)} vacancies")
    else:
        logger.warning("⚠️ Pickle files not found")
        df_pickle = pd.DataFrame()
        embeddings_pickle = np.array([])
except Exception as e:
    logger.error(f"❌ Error loading pickle files: {e}")
    df_pickle = pd.DataFrame()
    embeddings_pickle = np.array([])


@app.post("/vacancies/recommended_pickle")
async def recommended_pickle(file: UploadFile = File(...), top_n: int = 10):
    try:
        if df_pickle.empty or len(embeddings_pickle) == 0:
            raise HTTPException(status_code=500, detail="Pickle files not loaded")

        content = (await file.read()).decode(errors="ignore")
        text = clean_text(content)

        skills_list = [
            "python", "pandas", "numpy", "sql", "postgresql",
            "airflow", "docker", "excel", "git", "bi", "etl"
        ]
        found_skills = [s for s in skills_list if s in text]
        role = "bi аналитик" if "bi" in text else "data analyst"

        query_text = " ".join([role] + found_skills + [text])

        if model is None:
            raise HTTPException(status_code=500, detail="Model not loaded")

        user_emb = model.encode([query_text], normalize_embeddings=True)[0]

        similarities = cosine_similarity(user_emb, embeddings_pickle)

        if len(similarities.shape) > 0:
            idx = np.argsort(similarities)[::-1][:top_n]
            result = df_pickle.iloc[idx].copy()

            for col in result.columns:
                if result[col].dtype in ['float64', 'float32']:
                    result[col] = result[col].apply(safe_float_convert)

            result["similarity"] = [float(similarities[i]) for i in idx]
            recommendations = prepare_for_json(result.to_dict(orient="records"))
        else:
            recommendations = []

        return JSONResponse(content={
            "profile": {
                "role": role,
                "skills": found_skills,
                "about": text[:200] + "..." if len(text) > 200 else text
            },
            "recommendations": recommendations
        })
    except Exception as e:
        logger.error(f"Error in recommended_pickle: {traceback.format_exc()}")
        raise HTTPException(status_code=500, detail=str(e))


# =========================
# SINGLE VACANCY
# =========================
@app.get("/vacancies/{vacancy_id}")
async def get_vacancy(vacancy_id: int, db=Depends(get_db)):
    try:
        result = db.execute(text("""
            SELECT v.*, vt.description
            FROM vacancies v
            LEFT JOIN vacancy_texts vt ON vt.vacancy_id = v.id
            WHERE v.id = :id
        """), {"id": vacancy_id}).first()

        if not result:
            raise HTTPException(status_code=404, detail="Vacancy not found")

        vacancy = prepare_for_json(dict(result._mapping))
        for key in vacancy:
            if isinstance(vacancy[key], float) and (np.isnan(vacancy[key]) or np.isinf(vacancy[key])):
                vacancy[key] = None

        return JSONResponse(content=vacancy)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error in get_vacancy: {traceback.format_exc()}")
        raise HTTPException(status_code=500, detail=str(e))


# =========================
# RESUME UPLOAD
# =========================
@app.post("/resume/upload")
async def upload_resume(
        user_id: int = Form(...),
        file: UploadFile = File(...),
        db=Depends(get_db)
):
    try:
        content = (await file.read()).decode(errors="ignore")
        content = clean_text(content)

        skills = content[:500]
        about = content[:1000]

        embedding = build_user_embedding(skills + " " + skills + " " + about)

        # Проверяем существование пользователя
        user_exists = db.execute(text("SELECT id FROM users WHERE id = :uid"), {"uid": user_id}).first()
        if not user_exists:
            # Создаем пользователя если не существует
            db.execute(text("INSERT INTO users (id) VALUES (:uid)"), {"uid": user_id})
            db.commit()

        # Обновляем профиль пользователя
        db.execute(text("""
            INSERT INTO user_profiles (user_id, about) 
            VALUES (:uid, :about)
            ON CONFLICT (user_id) DO UPDATE SET about = :about
        """), {"about": about, "uid": user_id})

        db.execute(text("""
            UPDATE users
            SET embedding = :emb
            WHERE id = :uid
        """), {"emb": embedding, "uid": user_id})

        db.commit()
        return JSONResponse(content={"status": "resume processed", "user_id": user_id})
    except Exception as e:
        logger.error(f"Error in upload_resume: {traceback.format_exc()}")
        db.rollback()
        raise HTTPException(status_code=500, detail=str(e))


# =========================
# PARSE PDF RESUME
# =========================
@app.post("/resume/parse")
async def parse_resume(file: UploadFile = File(...)):
    try:
        content_bytes = await file.read()
        pdf_reader = PyPDF2.PdfReader(io.BytesIO(content_bytes))
        text = ""
        for page in pdf_reader.pages:
            text += page.extract_text() + "\n"
        text = text.strip()

        # ФИО
        fio_match = re.search(r"([А-ЯЁ][а-яё]+ [А-ЯЁ][а-яё]+(?: [А-ЯЁ][а-яё]+)?)", text)

        # Зарплата
        salary_match = re.search(r"(?:зарплата|желаемая зарплата|ожидаемая зарплата)[:\s]*([\d\s]+)", text,
                                 re.IGNORECASE)

        # Навыки
        skills_list = ["python", "sql", "docker", "pandas", "numpy", "airflow", "git", "excel", "bi", "etl", "java",
                       "javascript", "react", "aws"]
        found_skills = [s for s in skills_list if s.lower() in text.lower()]

        # Безопасное преобразование зарплаты
        desired_salary = None
        if salary_match:
            salary_str = re.sub(r"\s+", "", salary_match.group(1))
            if salary_str.isdigit():
                desired_salary = int(salary_str)

        return JSONResponse(content={
            "fio": fio_match.group(1) if fio_match else "",
            "about": text[:1000],
            "skills": found_skills,
            "desired_salary": desired_salary
        })
    except Exception as e:
        logger.error(f"Error in parse_resume: {traceback.format_exc()}")
        raise HTTPException(status_code=500, detail=str(e))


# =========================
# PROFILES - ИСПРАВЛЕНО
# =========================
@app.get("/profiles")
async def get_profiles(db=Depends(get_db)):
    try:
        # Проверяем соединение с БД
        db.execute(text("SELECT 1")).first()

        # Пробуем получить данные
        rows = db.execute(text("""
            SELECT u.id, up.about, up.desired_salary, up.skills
            FROM users u
            LEFT JOIN user_profiles up ON u.id = up.user_id
            WHERE up.user_id IS NOT NULL
            ORDER BY u.id
        """)).fetchall()

        profiles = []
        for r in rows:
            profile = {
                "id": r.id,
                "username": f"user_{r.id}",
                "about": getattr(r, "about", "") or "",
                "desired_salary": safe_float_convert(getattr(r, "desired_salary", None)),
                "skills": getattr(r, "skills", []) or []
            }
            profiles.append(profile)

        return JSONResponse(content=profiles)
    except Exception as e:
        logger.error(f"Error in get_profiles: {traceback.format_exc()}")
        raise HTTPException(status_code=500, detail=str(e))


# =========================
# COLD START
# =========================
@app.post("/coldstart")
async def coldstart(data: dict, db=Depends(get_db)):
    try:
        text_data = " ".join(data.get("skills", [])) + " " + data.get("about", "")
        emb = build_user_embedding(text_data)

        rows = db.execute(text("""
            SELECT id, title, city, salary_from, salary_to, published_at, embedding
            FROM vacancies
            WHERE is_active = true
        """)).fetchall()

        vacancies = []
        for r in rows:
            vac = prepare_for_json(dict(r._mapping))
            vac_emb = vac.get("embedding")
            if vac_emb is not None and emb:
                vac["semantic_score"] = float(cosine_similarity(emb, vac_emb))
            else:
                vac["semantic_score"] = 0.0

            for key in ['salary_from', 'salary_to', 'semantic_score']:
                if key in vac:
                    vac[key] = safe_float_convert(vac[key])
            vacancies.append(vac)

        ranked = sorted(vacancies, key=lambda x: x.get("semantic_score", 0), reverse=True)[:20]
        return JSONResponse(content=prepare_for_json(ranked))
    except Exception as e:
        logger.error(f"Error in coldstart: {traceback.format_exc()}")
        raise HTTPException(status_code=500, detail=str(e))


# =========================
# DASHBOARD
# =========================
def build_clusters(db):
    try:
        rows = db.execute(text("""
            SELECT id, embedding
            FROM vacancies
            WHERE embedding IS NOT NULL
            LIMIT 1500
        """)).fetchall()

        if not rows or len(rows) < 5:
            return []

        ids = [r.id for r in rows]
        vectors = [r.embedding for r in rows]

        n_clusters = min(5, len(rows))
        kmeans = KMeans(n_clusters=n_clusters, random_state=42, n_init=10)
        labels = kmeans.fit_predict(vectors)

        clusters = []
        for cid in range(n_clusters):
            cluster_ids = [ids[i] for i in range(len(ids)) if labels[i] == cid]
            if not cluster_ids:
                continue

            skills = db.execute(text("""
                SELECT s.name, COUNT(*) as cnt
                FROM vacancy_skills vs
                JOIN skills s ON s.id = vs.skill_id
                WHERE vs.vacancy_id = ANY(:ids)
                GROUP BY s.name
                ORDER BY cnt DESC
                LIMIT 5
            """), {"ids": cluster_ids}).fetchall()

            clusters.append({
                "cluster_id": cid,
                "top_skills": [{"name": r.name, "count": r.cnt} for r in skills]
            })
        return clusters
    except Exception as e:
        logger.error(f"Error building clusters: {e}")
        return []


@app.get("/dashboard")
async def dashboard(db=Depends(get_db)):
    try:
        total_vacancies = db.execute(text("""
            SELECT COUNT(*) as cnt
            FROM vacancies
            WHERE is_active = true
        """)).scalar() or 0

        active_vacancies = db.execute(text("""
            SELECT COUNT(*) as cnt
            FROM vacancies
            WHERE is_active = true
        """)).scalar() or 0

        filled_vacancies = total_vacancies - active_vacancies

        # Статистика навыков
        skill_stats = db.execute(text("""
            SELECT s.name, COUNT(*) as cnt
            FROM vacancy_skills vs
            JOIN skills s ON s.id = vs.skill_id
            GROUP BY s.name
            ORDER BY cnt DESC
            LIMIT 6
        """)).fetchall()

        skills_labels = [r.name for r in skill_stats] if skill_stats else []
        skills_values = [r.cnt for r in skill_stats] if skill_stats else []

        # Статистика профессий
        prof_stats = db.execute(text("""
            SELECT p.name, COUNT(*) as cnt
            FROM vacancy_professions vp
            JOIN professions p ON p.id = vp.profession_id
            GROUP BY p.name
            ORDER BY cnt DESC
            LIMIT 6
        """)).fetchall()

        prof_labels = [r.name for r in prof_stats] if prof_stats else []
        prof_values = [r.cnt for r in prof_stats] if prof_stats else []

        # Тренды
        trend_rows = db.execute(text("""
            SELECT date_trunc('month', published_at) as month,
                   COUNT(*) as count
            FROM vacancies
            WHERE published_at IS NOT NULL
            GROUP BY month
            ORDER BY month
        """)).fetchall()

        trend_labels = []
        trend_values = []
        for r in trend_rows:
            if r.month:
                trend_labels.append(r.month.strftime("%b %Y") if hasattr(r.month, 'strftime') else str(r.month))
                trend_values.append(r.count)

        # Средние зарплаты
        avg_salary_rows = db.execute(text("""
            SELECT p.name, AVG(v.salary_from) as avg_salary
            FROM vacancies v
            JOIN vacancy_professions vp ON vp.vacancy_id = v.id
            JOIN professions p ON p.id = vp.profession_id
            WHERE v.salary_from IS NOT NULL
            GROUP BY p.name
            ORDER BY avg_salary DESC
            LIMIT 6
        """)).fetchall()

        avg_salary_labels = [r.name for r in avg_salary_rows] if avg_salary_rows else []
        avg_salary_values = [float(r.avg_salary) for r in avg_salary_rows] if avg_salary_rows else []

        clusters = build_clusters(db)

        return JSONResponse(content={
            "summary": {
                "total_vacancies": total_vacancies,
                "active_vacancies": active_vacancies,
                "filled_vacancies": filled_vacancies
            },
            "skills_chart": {
                "labels": skills_labels,
                "values": skills_values
            },
            "professions_chart": {
                "labels": prof_labels,
                "values": prof_values
            },
            "trend_chart": {
                "labels": trend_labels,
                "values": trend_values
            },
            "avg_salary_chart": {
                "labels": avg_salary_labels,
                "values": avg_salary_values
            },
            "clusters": clusters
        })
    except Exception as e:
        logger.error(f"Error in dashboard: {traceback.format_exc()}")
        raise HTTPException(status_code=500, detail=str(e))


# =========================
# HEALTH CHECK
# =========================
@app.get("/health")
async def health_check():
    return {"status": "ok", "model": model is not None}


# =========================
# ЗАПУСК
# =========================
if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)