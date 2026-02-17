// Конфигурация
const API_BASE_URL = 'http://localhost:8000'; // Замените на ваш URL если нужно

// Переменные для хранения состояния
let currentVacancies = []; // Сохраняем все загруженные вакансии

// Вспомогательные функции
function showLoading() {
    document.getElementById('loading').style.display = 'flex';
}

function hideLoading() {
    document.getElementById('loading').style.display = 'none';
}

function formatJSON(data) {
    return JSON.stringify(data, null, 2);
}

function displayResult(elementId, data) {
    const element = document.getElementById(elementId);
    if (typeof data === 'string') {
        element.innerHTML = data;
    } else {
        element.innerHTML = `<pre>${formatJSON(data)}</pre>`;
    }
}

// Функция для переключения вкладок
function switchTab(tabId) {
    const tab = document.getElementById(tabId);
    if (tab) {
        const tabInstance = new bootstrap.Tab(tab);
        tabInstance.show();
    }
}

// Функция для загрузки детальной информации о вакансии по ID
async function loadVacancyDetails(vacancyId) {
    // Устанавливаем ID в поле поиска
    document.getElementById('vacancyId').value = vacancyId;

    // Загружаем детальную информацию
    showLoading();
    try {
        const response = await fetch(`${API_BASE_URL}/vacancies/${vacancyId}`);
        if (!response.ok) {
            if (response.status === 404) {
                throw new Error('Вакансия не найдена');
            }
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();

        let html = `
            <div class="vacancy-item" style="border-left-color: var(--success-color);">
                <div class="vacancy-title">${data.title || 'Без названия'}</div>
                <div class="vacancy-detail"><i class="bi bi-building"></i> ${data.company || 'Не указано'}</div>
                <div class="vacancy-detail"><i class="bi bi-geo-alt"></i> ${data.city || 'Не указано'}</div>
                <div class="vacancy-detail"><i class="bi bi-cash"></i> ${data.salary_from ? data.salary_from + ' ₽' : 'По договорённости'}</div>
                <div class="vacancy-detail"><i class="bi bi-briefcase"></i> Опыт: ${data.experience || 'Не указан'}</div>
                <div class="vacancy-detail"><i class="bi bi-clock"></i> Занятость: ${data.employment || 'Не указана'}</div>
                <div class="vacancy-detail"><i class="bi bi-calendar"></i> Опубликовано: ${data.published_at ? new Date(data.published_at).toLocaleDateString() : 'Не указано'}</div>
                <div class="vacancy-detail"><i class="bi bi-link"></i> <a href="${data.url}" target="_blank">Ссылка на вакансию</a></div>
                ${data.description ? `<div class="mt-2"><strong>Описание:</strong><br>${data.description}</div>` : ''}
            </div>
        `;
        document.getElementById('vacancyByIdResult').innerHTML = html;

        // Подсвечиваем выбранную вакансию в списке
        highlightSelectedVacancy(vacancyId);

    } catch (error) {
        document.getElementById('vacancyByIdResult').innerHTML = `<div class="text-danger">Ошибка: ${error.message}</div>`;
        console.error('Error:', error);
    }
    hideLoading();
}

// Функция для подсветки выбранной вакансии
function highlightSelectedVacancy(vacancyId) {
    // Убираем подсветку у всех вакансий
    document.querySelectorAll('.vacancy-item').forEach(item => {
        item.style.borderLeftColor = 'var(--primary-color)';
        item.style.backgroundColor = 'white';
    });

    // Подсвечиваем выбранную вакансию
    const selectedItem = document.querySelector(`[data-vacancy-id="${vacancyId}"]`);
    if (selectedItem) {
        selectedItem.style.borderLeftColor = 'var(--success-color)';
        selectedItem.style.backgroundColor = '#f0f9ff';

        // Прокручиваем к выбранной вакансии
        selectedItem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
}

// GET /vacancies
async function getAllVacancies() {
    showLoading();
    try {
        const response = await fetch(`${API_BASE_URL}/vacancies`);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();

        if (Array.isArray(data) && data.length > 0) {
            currentVacancies = data; // Сохраняем вакансии
            let html = '';
            data.forEach(vacancy => {
                html += `
                    <div class="vacancy-item" data-vacancy-id="${vacancy.id}" onclick="loadVacancyDetails(${vacancy.id})" style="cursor: pointer;">
                        <div class="vacancy-title">${vacancy.title || 'Без названия'}</div>
                        <div class="vacancy-detail"><i class="bi bi-building"></i> ${vacancy.company || 'Не указано'}</div>
                        <div class="vacancy-detail"><i class="bi bi-geo-alt"></i> ${vacancy.city || 'Не указано'}</div>
                        <div class="vacancy-detail"><i class="bi bi-cash"></i> ${vacancy.salary_from ? vacancy.salary_from + ' ₽' : 'По договорённости'}</div>
                        <div class="vacancy-detail"><i class="bi bi-box-arrow-up-right"></i> ID: ${vacancy.id}</div>
                    </div>
                `;
            });
            document.getElementById('allVacanciesResult').innerHTML = html;
            document.getElementById('totalVacancies').textContent = data.length;
        } else {
            displayResult('allVacanciesResult', data);
        }
    } catch (error) {
        displayResult('allVacanciesResult', `<div class="text-danger">Ошибка: ${error.message}</div>`);
        console.error('Error:', error);
    }
    hideLoading();
}

// GET /vacancies/{vacancy_id}
async function getVacancyById() {
    const id = document.getElementById('vacancyId').value;
    if (!id) {
        alert('Введите ID вакансии');
        return;
    }

    await loadVacancyDetails(id);
}

// GET /vacancies/recommended?user_id=
async function getRecommended() {
    const userId = document.getElementById('recommendedUserId').value;
    if (!userId) {
        alert('Введите user_id');
        return;
    }

    showLoading();
    try {
        const response = await fetch(`${API_BASE_URL}/vacancies/recommended?user_id=${userId}`);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();

        if (Array.isArray(data) && data.length > 0) {
            let html = '';
            data.forEach(vacancy => {
                html += `
                    <div class="vacancy-item" onclick="loadVacancyDetails(${vacancy.id})" style="cursor: pointer;">
                        <div class="vacancy-title">${vacancy.title || 'Без названия'}</div>
                        <div class="vacancy-detail"><i class="bi bi-building"></i> ${vacancy.company || 'Не указано'}</div>
                        <div class="vacancy-detail"><i class="bi bi-geo-alt"></i> ${vacancy.city || 'Не указано'}</div>
                        <div class="vacancy-detail"><i class="bi bi-cash"></i> ${vacancy.salary || 'Не указано'}</div>
                        <div class="vacancy-detail"><i class="bi bi-star"></i> Оценка: ${vacancy.final_score ? vacancy.final_score.toFixed(3) : 'N/A'}</div>
                        <div class="vacancy-detail"><i class="bi bi-box-arrow-up-right"></i> ID: ${vacancy.id}</div>
                        ${vacancy.explanation && vacancy.explanation.length ?
                            `<div class="mt-2">${vacancy.explanation.map(e => `<span class="explanation-badge">${e}</span>`).join(' ')}</div>`
                            : ''}
                    </div>
                `;
            });
            document.getElementById('recommendedResult').innerHTML = html;
        } else {
            displayResult('recommendedResult', data);
        }
    } catch (error) {
        displayResult('recommendedResult', `<div class="text-danger">Ошибка: ${error.message}</div>`);
        console.error('Error:', error);
    }
    hideLoading();
}

// POST /vacancies/recommended_pickle
async function getPickleRecommendations() {
    const fileInput = document.getElementById('pickleFile');
    const topN = document.getElementById('topN').value;

    if (!fileInput.files[0]) {
        alert('Выберите pickle файл');
        return;
    }

    showLoading();
    const formData = new FormData();
    formData.append('file', fileInput.files[0]);

    try {
        const response = await fetch(`${API_BASE_URL}/vacancies/recommended_pickle?top_n=${topN}`, {
            method: 'POST',
            body: formData
        });
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();

        let html = '<div class="mb-3">';
        if (data.profile) {
            html += `<h6>Профиль:</h6>`;
            html += `<p><strong>Роль:</strong> ${data.profile.role}</p>`;
            html += `<p><strong>Навыки:</strong> ${data.profile.skills.join(', ')}</p>`;
            html += `<p><strong>О себе:</strong> ${data.profile.about}</p>`;
        }
        html += '<h6>Рекомендации:</h6>';
        if (data.recommendations && data.recommendations.length > 0) {
            data.recommendations.forEach(rec => {
                html += `
                    <div class="vacancy-item" onclick="if(${rec.id}) loadVacancyDetails(${rec.id})" style="cursor: pointer;">
                        <div class="vacancy-title">${rec.title || 'Без названия'}</div>
                        <div class="vacancy-detail"><i class="bi bi-building"></i> ${rec.company || 'Не указано'}</div>
                        <div class="vacancy-detail"><i class="bi bi-star"></i> Схожесть: ${rec.similarity ? (rec.similarity * 100).toFixed(1) + '%' : 'N/A'}</div>
                        ${rec.id ? `<div class="vacancy-detail"><i class="bi bi-box-arrow-up-right"></i> ID: ${rec.id}</div>` : ''}
                    </div>
                `;
            });
        } else {
            html += '<p>Нет рекомендаций</p>';
        }
        html += '</div>';
        document.getElementById('pickleResult').innerHTML = html;
    } catch (error) {
        displayResult('pickleResult', `<div class="text-danger">Ошибка: ${error.message}</div>`);
        console.error('Error:', error);
    }
    hideLoading();
}

// POST /resume/upload
async function uploadResume() {
    const fileInput = document.getElementById('resumeFile');
    const userId = document.getElementById('uploadUserId').value;

    if (!fileInput.files[0]) {
        alert('Выберите файл');
        return;
    }

    showLoading();
    const formData = new FormData();
    formData.append('user_id', userId);
    formData.append('file', fileInput.files[0]);

    try {
        const response = await fetch(`${API_BASE_URL}/resume/upload`, {
            method: 'POST',
            body: formData
        });
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();

        // Красивое отображение результата загрузки
        let html = `
            <div class="upload-success">
                <div class="success-icon">
                    <i class="bi bi-check-circle-fill"></i>
                </div>
                <h5>Резюме успешно загружено!</h5>
                <div class="upload-details">
                    <p><i class="bi bi-person-badge"></i> <strong>User ID:</strong> ${data.user_id}</p>
                    <p><i class="bi bi-file-text"></i> <strong>Файл:</strong> ${fileInput.files[0].name}</p>
                    <p><i class="bi bi-clock"></i> <strong>Время:</strong> ${new Date().toLocaleString()}</p>
                    <p><i class="bi bi-check2-circle"></i> <strong>Статус:</strong> <span class="status-badge">${data.status}</span></p>
                </div>
                <div class="alert alert-info mt-3">
                    <i class="bi bi-info-circle"></i> Резюме обработано и сохранено в профиле пользователя
                </div>
            </div>
        `;

        // Добавляем кнопку для просмотра профиля
        html += `
            <div class="text-center mt-3">
                <button class="btn btn-sm btn-outline-primary" onclick="getProfiles()">
                    <i class="bi bi-people"></i> Посмотреть все профили
                </button>
                <button class="btn btn-sm btn-outline-success" onclick="document.getElementById('recommendedUserId').value = ${data.user_id}; getRecommended(); switchTab('recommendations-tab');">
                    <i class="bi bi-star"></i> Получить рекомендации
                </button>
            </div>
        `;

        document.getElementById('uploadResumeResult').innerHTML = html;
    } catch (error) {
        document.getElementById('uploadResumeResult').innerHTML = `
            <div class="upload-error">
                <div class="error-icon">
                    <i class="bi bi-exclamation-triangle-fill"></i>
                </div>
                <h5>Ошибка загрузки</h5>
                <p>${error.message}</p>
                <button class="btn btn-sm btn-outline-danger mt-2" onclick="uploadResume()">
                    <i class="bi bi-arrow-repeat"></i> Попробовать снова
                </button>
            </div>
        `;
        console.error('Error:', error);
    }
    hideLoading();
}

// POST /resume/parse
async function parseResume() {
    const fileInput = document.getElementById('parseFile');

    if (!fileInput.files[0]) {
        alert('Выберите PDF файл');
        return;
    }

    showLoading();
    const formData = new FormData();
    formData.append('file', fileInput.files[0]);

    try {
        const response = await fetch(`${API_BASE_URL}/resume/parse`, {
            method: 'POST',
            body: formData
        });
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();

        // Красивое отображение распарсенного резюме
        let html = `
            <div class="resume-card">
                <div class="resume-header">
                    <div class="resume-avatar">
                        <i class="bi bi-person-circle"></i>
                    </div>
                    <div class="resume-title">
                        <h4>${data.fio || 'Имя не указано'}</h4>
                        <span class="resume-badge">Распарсено PDF</span>
                    </div>
                </div>

                <div class="resume-section">
                    <h6><i class="bi bi-person-vcard"></i> Личная информация</h6>
                    <div class="resume-grid">
                        <div class="resume-item">
                            <span class="resume-label">ФИО:</span>
                            <span class="resume-value">${data.fio || 'Не указано'}</span>
                        </div>
                        ${data.desired_salary ? `
                        <div class="resume-item">
                            <span class="resume-label">Желаемая зарплата:</span>
                            <span class="resume-value salary-value">${data.desired_salary.toLocaleString()} ₽</span>
                        </div>
                        ` : ''}
                    </div>
                </div>

                <div class="resume-section">
                    <h6><i class="bi bi-chat-text"></i> О себе</h6>
                    <div class="resume-about">
                        ${data.about ? data.about : 'Информация отсутствует'}
                    </div>
                </div>

                <div class="resume-section">
                    <h6><i class="bi bi-tags"></i> Навыки</h6>
                    <div class="skills-container">
                        ${data.skills && data.skills.length ?
                            data.skills.map(skill => `<span class="skill-tag">${skill}</span>`).join('')
                            : '<span class="text-muted">Навыки не найдены</span>'}
                    </div>
                </div>

                <div class="resume-footer">
                    <small class="text-muted">
                        <i class="bi bi-file-pdf"></i> Файл: ${fileInput.files[0].name} |
                        <i class="bi bi-calendar"></i> ${new Date().toLocaleString()}
                    </small>
                </div>
            </div>
        `;

        document.getElementById('parseResumeResult').innerHTML = html;
    } catch (error) {
        document.getElementById('parseResumeResult').innerHTML = `
            <div class="upload-error">
                <div class="error-icon">
                    <i class="bi bi-exclamation-triangle-fill"></i>
                </div>
                <h5>Ошибка парсинга</h5>
                <p>${error.message}</p>
                <button class="btn btn-sm btn-outline-danger mt-2" onclick="parseResume()">
                    <i class="bi bi-arrow-repeat"></i> Попробовать снова
                </button>
            </div>
        `;
        console.error('Error:', error);
    }
    hideLoading();
}

// GET /profiles
async function getProfiles() {
    showLoading();
    try {
        const response = await fetch(`${API_BASE_URL}/profiles`);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();

        if (Array.isArray(data) && data.length > 0) {
            let html = '';
            data.forEach(profile => {
                html += `
                    <div class="vacancy-item">
                        <div class="vacancy-title">Пользователь ID: ${profile.id || 'Не указан'}</div>
                        <div class="vacancy-detail"><i class="bi bi-person"></i> ${profile.username || 'Без имени'}</div>
                        ${profile.about ? `<div class="vacancy-detail"><i class="bi bi-chat"></i> ${profile.about.substring(0, 200)}${profile.about.length > 200 ? '...' : ''}</div>` : ''}
                        ${profile.skills && profile.skills.length ?
                            `<div class="vacancy-detail"><i class="bi bi-tags"></i> ${profile.skills.join(', ')}</div>`
                            : ''}
                        ${profile.desired_salary ?
                            `<div class="vacancy-detail"><i class="bi bi-cash"></i> ${profile.desired_salary.toLocaleString()} ₽</div>`
                            : ''}
                    </div>
                `;
            });
            document.getElementById('profilesResult').innerHTML = html;
        } else {
            displayResult('profilesResult', data);
        }
    } catch (error) {
        displayResult('profilesResult', `<div class="text-danger">Ошибка: ${error.message}</div>`);
        console.error('Error:', error);
    }
    hideLoading();
}

// POST /coldstart
async function coldstart() {
    const skills = document.getElementById('coldstartSkills').value.split(',').map(s => s.trim());
    const about = document.getElementById('coldstartAbout').value;

    showLoading();
    try {
        const response = await fetch(`${API_BASE_URL}/coldstart`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                skills: skills,
                about: about
            })
        });
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();

        if (Array.isArray(data) && data.length > 0) {
            let html = '';
            data.forEach(vacancy => {
                html += `
                    <div class="vacancy-item" onclick="loadVacancyDetails(${vacancy.id})" style="cursor: pointer;">
                        <div class="vacancy-title">${vacancy.title || 'Без названия'}</div>
                        <div class="vacancy-detail"><i class="bi bi-building"></i> ${vacancy.company || 'Не указано'}</div>
                        <div class="vacancy-detail"><i class="bi bi-geo-alt"></i> ${vacancy.city || 'Не указано'}</div>
                        <div class="vacancy-detail"><i class="bi bi-cash"></i> ${vacancy.salary_from ? vacancy.salary_from + ' ₽' : 'По договорённости'}</div>
                        <div class="vacancy-detail"><i class="bi bi-star"></i> Семантическая оценка: ${vacancy.semantic_score ? (vacancy.semantic_score * 100).toFixed(1) + '%' : 'N/A'}</div>
                        <div class="vacancy-detail"><i class="bi bi-box-arrow-up-right"></i> ID: ${vacancy.id}</div>
                    </div>
                `;
            });
            document.getElementById('coldstartResult').innerHTML = html;
        } else {
            displayResult('coldstartResult', data);
        }
    } catch (error) {
        displayResult('coldstartResult', `<div class="text-danger">Ошибка: ${error.message}</div>`);
        console.error('Error:', error);
    }
    hideLoading();
}

// GET /dashboard
async function getDashboard() {
    showLoading();
    try {
        const response = await fetch(`${API_BASE_URL}/dashboard`);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();

        // Обновляем статистику
        if (data.summary) {
            document.getElementById('totalVacancies').textContent = data.summary.total_vacancies || '-';
            document.getElementById('activeVacancies').textContent = data.summary.active_vacancies || '-';
            document.getElementById('filledVacancies').textContent = data.summary.filled_vacancies || '-';
        }

        let html = '<h6>Статистика:</h6>';
        if (data.summary) {
            html += `<p>Всего вакансий: ${data.summary.total_vacancies}</p>`;
            html += `<p>Активных: ${data.summary.active_vacancies}</p>`;
            html += `<p>Закрытых: ${data.summary.filled_vacancies}</p>`;
        }

        if (data.skills_chart && data.skills_chart.labels && data.skills_chart.labels.length) {
            html += '<h6 class="mt-3">Топ навыки:</h6>';
            html += '<ul>';
            data.skills_chart.labels.forEach((label, i) => {
                html += `<li>${label}: ${data.skills_chart.values[i]}</li>`;
            });
            html += '</ul>';
        }

        if (data.professions_chart && data.professions_chart.labels && data.professions_chart.labels.length) {
            html += '<h6 class="mt-3">Топ профессий:</h6>';
            html += '<ul>';
            data.professions_chart.labels.forEach((label, i) => {
                html += `<li>${label}: ${data.professions_chart.values[i]}</li>`;
            });
            html += '</ul>';
        }

        if (data.clusters && data.clusters.length) {
            html += '<h6 class="mt-3">Кластеры вакансий:</h6>';
            data.clusters.forEach(cluster => {
                html += `<div class="mb-2"><strong>Кластер ${cluster.cluster_id}:</strong> `;
                if (cluster.top_skills && cluster.top_skills.length) {
                    html += cluster.top_skills.map(s => s.name).join(', ');
                }
                html += '</div>';
            });
        }

        document.getElementById('dashboardResult').innerHTML = html;
    } catch (error) {
        displayResult('dashboardResult', `<div class="text-danger">Ошибка: ${error.message}</div>`);
        console.error('Error:', error);
    }
    hideLoading();
}

// Отображение имени файла при выборе
document.addEventListener('DOMContentLoaded', function() {
    // Pickle file
    document.getElementById('pickleFile')?.addEventListener('change', function(e) {
        const fileName = e.target.files[0]?.name;
        if (fileName) {
            const infoDiv = document.createElement('div');
            infoDiv.className = 'file-info';
            infoDiv.innerHTML = `<i class="bi bi-file-binary"></i> ${fileName}`;
            const container = this.closest('.file-upload');
            const oldInfo = container.querySelector('.file-info');
            if (oldInfo) oldInfo.remove();
            container.appendChild(infoDiv);
        }
    });

    // Resume file
    document.getElementById('resumeFile')?.addEventListener('change', function(e) {
        const fileName = e.target.files[0]?.name;
        if (fileName) {
            const infoDiv = document.createElement('div');
            infoDiv.className = 'file-info';
            infoDiv.innerHTML = `<i class="bi bi-file-text"></i> ${fileName}`;
            const container = this.closest('.file-upload');
            const oldInfo = container.querySelector('.file-info');
            if (oldInfo) oldInfo.remove();
            container.appendChild(infoDiv);
        }
    });

    // Parse file
    document.getElementById('parseFile')?.addEventListener('change', function(e) {
        const fileName = e.target.files[0]?.name;
        if (fileName) {
            const infoDiv = document.createElement('div');
            infoDiv.className = 'file-info';
            infoDiv.innerHTML = `<i class="bi bi-file-pdf"></i> ${fileName}`;
            const container = this.closest('.file-upload');
            const oldInfo = container.querySelector('.file-info');
            if (oldInfo) oldInfo.remove();
            container.appendChild(infoDiv);
        }
    });

    // Загружаем начальные данные
    getAllVacancies();
    getProfiles();
    getDashboard();
});

// Делаем функции глобальными для вызова из HTML
window.getAllVacancies = getAllVacancies;
window.getVacancyById = getVacancyById;
window.getRecommended = getRecommended;
window.getPickleRecommendations = getPickleRecommendations;
window.uploadResume = uploadResume;
window.parseResume = parseResume;
window.getProfiles = getProfiles;
window.coldstart = coldstart;
window.getDashboard = getDashboard;
window.loadVacancyDetails = loadVacancyDetails;
window.switchTab = switchTab;