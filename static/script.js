// Глобальные переменные
let resourceCounter = 0;
let equipmentCounter = 0;
let availableResources = [];
let availableEquipment = [];
let testRunCounter = 0;

// Тестовая консоль
function getTestConsoleElements() {
    return {
        container: document.getElementById('test-console'),
        log: document.getElementById('test-console-log'),
        toggle: document.getElementById('test-console-toggle')
    };
}

function formatTime(date) {
    return date.toLocaleTimeString('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    });
}

function logToTestConsole(level, message) {
    const { log } = getTestConsoleElements();
    const time = formatTime(new Date());
    const safeMessage = typeof message === 'string' ? message : JSON.stringify(message);

    if (!log) {
        console[level === 'error' ? 'error' : 'log'](`[TEST ${level}] ${safeMessage}`);
        return;
    }

    const entry = document.createElement('div');
    entry.className = `test-log-entry test-log-${level}`;

    const timeSpan = document.createElement('span');
    timeSpan.className = 'test-log-time';
    timeSpan.textContent = time;

    const textSpan = document.createElement('span');
    textSpan.className = 'test-log-text';
    textSpan.textContent = safeMessage;

    entry.appendChild(timeSpan);
    entry.appendChild(textSpan);
    log.appendChild(entry);
    log.scrollTop = log.scrollHeight;
}

function clearTestConsole() {
    const { log } = getTestConsoleElements();
    if (log) {
        log.innerHTML = '';
    }
}

function initTestConsole() {
    const { container, toggle } = getTestConsoleElements();
    if (!container || !toggle) return;

    // Начальное состояние: свернута
    container.classList.add('collapsed');
    container.classList.remove('expanded');

    toggle.addEventListener('click', function () {
        const isCollapsed = container.classList.contains('collapsed');
        if (isCollapsed) {
            container.classList.remove('collapsed');
            container.classList.add('expanded');
            logToTestConsole('info', 'Консоль развернута');
        } else {
            container.classList.add('collapsed');
            container.classList.remove('expanded');
            logToTestConsole('info', 'Консоль свернута');
        }
    });

    // Логируем глобальные ошибки в тестовую консоль
    window.addEventListener('error', function (event) {
        logToTestConsole('error', `Глобальная ошибка: ${event.message}`);
    });

    window.addEventListener('unhandledrejection', function (event) {
        logToTestConsole('error', `Необработанное отклонение промиса: ${event.reason}`);
    });

    logToTestConsole('header', 'Тестовая консоль инициализирована');
}

// Набор UI‑тестов
const uiTests = [
    {
        id: 'catalogs-load',
        name: 'Каталоги ресурсов и оборудования загружаются без ошибок',
        async run() {
            await loadCatalogs();
            if (!Array.isArray(availableResources) || availableResources.length === 0) {
                throw new Error('Каталог ресурсов пуст или не загружен');
            }
            if (!Array.isArray(availableEquipment) || availableEquipment.length === 0) {
                throw new Error('Каталог оборудования пуст или не загружен');
            }
        }
    },
    {
        id: 'api-analyze-response',
        name: 'API /api/analyze возвращает корректный формат и обрабатывает ошибки',
        async run() {
            const response = await fetch('/api/analyze', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    resources: [],
                    equipment: [],
                    available_time: 0
                })
            });

            const data = await response.json();

            if (typeof data.success !== 'boolean') {
                throw new Error('Ответ API не содержит флаг success');
            }
            if (data.success && (!Array.isArray(data.plans) || !Array.isArray(data.available_recipes))) {
                throw new Error('Ответ API не содержит ожидаемые поля plans/available_recipes');
            }
        }
    },
    {
        id: 'results-tabs-visibility',
        name: 'Вкладки результатов переключаются корректно без конфликтов классов',
        async run() {
            const resultsSection = document.getElementById('results-section');
            if (!resultsSection) {
                throw new Error('Блок результатов не найден');
            }

            // Убедимся, что блок отображается
            resultsSection.style.display = 'block';

            const tabButtons = document.querySelectorAll('.tab-btn');
            const recipesTab = document.getElementById('recipes-tab');
            const plansTab = document.getElementById('plans-tab');

            if (tabButtons.length < 2 || !recipesTab || !plansTab) {
                throw new Error('Табы результатов не найдены');
            }

            // Клик по вкладке "Планы"
            tabButtons[1].click();
            await new Promise(resolve => setTimeout(resolve, 50));

            if (!plansTab.classList.contains('active')) {
                throw new Error('Вкладка планов не активировалась');
            }
            if (recipesTab.classList.contains('active')) {
                throw new Error('Вкладка рецептов осталась активной после переключения');
            }
        }
    },
    {
        id: 'visualization-charts',
        name: 'Графики визуализации строятся без ошибок анимации',
        async run() {
            const mockPlans = [
                {
                    recipe_name: 'Тестовый план 1',
                    efficiency: 0.8,
                    total_cost: 1000,
                    expected_output: 50,
                    total_time: 10,
                    success_probability: 0.9
                },
                {
                    recipe_name: 'Тестовый план 2',
                    efficiency: 0.4,
                    total_cost: 500,
                    expected_output: 20,
                    total_time: 5,
                    success_probability: 0.6
                }
            ];

            displayVisualization(mockPlans);
            await new Promise(resolve => setTimeout(resolve, 300));

            const efficiencyCanvas = document.getElementById('efficiencyChart');
            const costCanvas = document.getElementById('costChart');
            const timeCanvas = document.getElementById('timeChart');
            const resourcesCanvas = document.getElementById('resourcesChart');

            if (!efficiencyCanvas || !costCanvas || !timeCanvas || !resourcesCanvas) {
                throw new Error('Не все графики визуализации были созданы');
            }

            // Повторный вызов визуализации не должен ломать графики
            displayVisualization(mockPlans);
            await new Promise(resolve => setTimeout(resolve, 300));

            if (!document.getElementById('efficiencyChart')) {
                throw new Error('После повторного вызова визуализации графики не были пересозданы');
            }
        }
    },
    {
        id: 'no-recipes-message',
        name: 'Сообщение при отсутствии доступных рецептов отображается корректно',
        async run() {
            const recipesList = document.getElementById('recipes-list');
            if (!recipesList) {
                throw new Error('Элемент списка рецептов не найден');
            }

            displayRecipes([]);
            const text = (recipesList.textContent || '').trim();
            if (!text.includes('Нет доступных рецептов для текущего состояния ресурсов')) {
                throw new Error('Ожидаемое сообщение об отсутствии рецептов не отображается');
            }
        }
    },
    {
        id: 'show-error-ui',
        name: 'UI корректно отображает общую ошибку анализа',
        async run() {
            const resultsSection = document.getElementById('results-section');
            const recipesList = document.getElementById('recipes-list');
            const plansList = document.getElementById('plans-list');

            if (!resultsSection || !recipesList || !plansList) {
                throw new Error('Элементы секции результатов не найдены');
            }

            const testMessage = 'Тестовая ошибка интерфейса';
            showError(testMessage);

            if (resultsSection.style.display !== 'block') {
                throw new Error('Секция результатов не была отображена после вызова showError');
            }

            const recipesText = (recipesList.textContent || '').trim();
            if (!recipesText.includes(testMessage)) {
                throw new Error('Сообщение ошибки не отображается в списке рецептов');
            }

            if (plansList.textContent.trim() !== '') {
                throw new Error('Список планов должен быть очищен при ошибке');
            }
        }
    },
    {
        id: 'resource-equipment-crud',
        name: 'Добавление и удаление ресурсов/оборудования не приводит к ошибкам интерфейса',
        async run() {
            const resourcesList = document.getElementById('resources-list');
            const equipmentList = document.getElementById('equipment-list');

            if (!resourcesList || !equipmentList) {
                throw new Error('Списки ресурсов или оборудования не найдены');
            }

            const resBefore = resourcesList.children.length;
            const eqBefore = equipmentList.children.length;

            addResource();
            addEquipment();

            const resAfterAdd = resourcesList.children.length;
            const eqAfterAdd = equipmentList.children.length;

            if (resAfterAdd !== resBefore + 1) {
                throw new Error('Ресурс не был добавлен корректно');
            }
            if (eqAfterAdd !== eqBefore + 1) {
                throw new Error('Оборудование не было добавлено корректно');
            }

            // Удаляем последние добавленные элементы
            removeResource(resourceCounter);
            removeEquipment(equipmentCounter);

            const resAfterRemove = resourcesList.children.length;
            const eqAfterRemove = equipmentList.children.length;

            if (resAfterRemove !== resBefore) {
                throw new Error('Ресурс не был удалён корректно');
            }
            if (eqAfterRemove !== eqBefore) {
                throw new Error('Оборудование не было удалено корректно');
            }
        }
    },
    {
        id: 'test-console-toggle-animation',
        name: 'Анимация появления/скрытия тестовой консоли работает корректно',
        async run() {
            const { container, toggle } = getTestConsoleElements();
            if (!container || !toggle) {
                throw new Error('Элементы тестовой консоли не найдены');
            }

            const initiallyCollapsed = container.classList.contains('collapsed');
            toggle.click();
            await new Promise(resolve => setTimeout(resolve, 200));

            const afterFirstClickCollapsed = container.classList.contains('collapsed');
            if (initiallyCollapsed === afterFirstClickCollapsed) {
                throw new Error('Состояние консоли не изменилось после первого клика');
            }

            toggle.click();
            await new Promise(resolve => setTimeout(resolve, 200));

            const afterSecondClickCollapsed = container.classList.contains('collapsed');
            if (afterSecondClickCollapsed !== initiallyCollapsed) {
                throw new Error('Состояние консоли не вернулось в исходное после второго клика');
            }
        }
    }
];

async function runAllTests() {
    // Не очищаем прошлые логи, а ярко отделяем новые запуски
    testRunCounter += 1;
    logToTestConsole('info', ''); // пустая строка для отступа
    logToTestConsole('header', '════════════════════════════════════════════');
    logToTestConsole('header', `Новый запуск UI‑тестов #${testRunCounter}`);
    logToTestConsole('header', '════════════════════════════════════════════');

    for (const test of uiTests) {
        const start = performance.now();
        logToTestConsole('info', `▶ ${test.name}`);
        try {
            await test.run();
            const duration = (performance.now() - start).toFixed(1);
            logToTestConsole('success', `✔ ${test.name} (${duration} мс)`);
        } catch (error) {
            logToTestConsole('error', `✖ ${test.name}: ${error.message || error}`);
        }
    }

    logToTestConsole('info', 'Все тесты завершены');
}

// Инициализация при загрузке страницы
document.addEventListener('DOMContentLoaded', async function() {
    initTestConsole();
    // Загружаем каталоги ресурсов и оборудования
    await loadCatalogs();
    // Добавляем начальные примеры ресурсов и оборудования
    addResource();
    addEquipment();
});

// Загрузка каталогов
async function loadCatalogs() {
    try {
        const [resourcesRes, equipmentRes] = await Promise.all([
            fetch('/api/resources'),
            fetch('/api/equipment')
        ]);
        
        const resourcesData = await resourcesRes.json();
        const equipmentData = await equipmentRes.json();
        
        if (resourcesData.success) {
            availableResources = resourcesData.resources;
        }
        if (equipmentData.success) {
            availableEquipment = equipmentData.equipment;
        }
    } catch (error) {
        console.error('Ошибка загрузки каталогов:', error);
        logToTestConsole('error', 'Ошибка загрузки каталогов: ' + (error.message || error));
    }
}

// Загрузка примера данных (Биоэтанол)
function loadExample() {
    // Очистка существующих данных
    document.getElementById('resources-list').innerHTML = '';
    document.getElementById('equipment-list').innerHTML = '';
    resourceCounter = 0;
    equipmentCounter = 0;
    
    // Установка времени
    document.getElementById('available_time').value = 100;
    
    // Добавление ресурсов для биоэтанола
    const resources = [
        { id: 'sugar', name: 'Сахар', qty: 5000, unit: 'кг' },
        { id: 'yeast', name: 'Дрожжи', qty: 200, unit: 'кг' },
        { id: 'water', name: 'Вода', qty: 15000, unit: 'л' }
    ];
    
    resources.forEach(res => {
        resourceCounter++;
        const resourcesList = document.getElementById('resources-list');
        const resourceItem = document.createElement('div');
        resourceItem.className = 'resource-item';
        resourceItem.id = `resource-${resourceCounter}`;
        
        resourceItem.innerHTML = `
            <input type="text" placeholder="ID ресурса" value="${res.id}" id="res-id-${resourceCounter}">
            <input type="text" placeholder="Название" value="${res.name}" id="res-name-${resourceCounter}">
            <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 5px;">
                <input type="number" placeholder="Количество" value="${res.qty}" min="0" step="0.1" id="res-qty-${resourceCounter}">
                <select id="res-unit-${resourceCounter}">
                    <option value="кг" ${res.unit === 'кг' ? 'selected' : ''}>кг</option>
                    <option value="л" ${res.unit === 'л' ? 'selected' : ''}>л</option>
                    <option value="шт">шт</option>
                    <option value="кВт·ч">кВт·ч</option>
                </select>
            </div>
            <button class="btn-remove" onclick="removeResource(${resourceCounter})">Удалить</button>
        `;
        
        resourcesList.appendChild(resourceItem);
    });
    
    // Добавление оборудования для биоэтанола
    const equipment = [
        { id: 'fermenter', name: 'Ферментер', type: 'fermenter' },
        { id: 'distiller', name: 'Дистиллятор', type: 'distiller' }
    ];
    
    equipment.forEach(eq => {
        equipmentCounter++;
        const equipmentList = document.getElementById('equipment-list');
        const equipmentItem = document.createElement('div');
        equipmentItem.className = 'equipment-item';
        equipmentItem.id = `equipment-${equipmentCounter}`;
        
        equipmentItem.innerHTML = `
            <input type="text" placeholder="ID оборудования" value="${eq.id}" id="eq-id-${equipmentCounter}">
            <input type="text" placeholder="Название" value="${eq.name}" id="eq-name-${equipmentCounter}">
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 5px;">
                <select id="eq-type-${equipmentCounter}">
                    <option value="general">Общее</option>
                    <option value="reactor">Реактор</option>
                    <option value="furnace">Печь</option>
                    <option value="fermenter" ${eq.type === 'fermenter' ? 'selected' : ''}>Ферментер</option>
                    <option value="distiller" ${eq.type === 'distiller' ? 'selected' : ''}>Дистиллятор</option>
                    <option value="extruder">Экструдер</option>
                </select>
                <label style="display: flex; align-items: center; gap: 5px;">
                    <input type="checkbox" id="eq-available-${equipmentCounter}" checked>
                    Доступно
                </label>
            </div>
            <button class="btn-remove" onclick="removeEquipment(${equipmentCounter})">Удалить</button>
        `;
        
        equipmentList.appendChild(equipmentItem);
    });
}

// Добавление ресурса
function addResource() {
    resourceCounter++;
    const resourcesList = document.getElementById('resources-list');
    
    const resourceItem = document.createElement('div');
    resourceItem.className = 'resource-item';
    resourceItem.id = `resource-${resourceCounter}`;
    
    // Создаем опции для выпадающего списка
    let resourceOptions = '<option value="">-- Выберите ресурс --</option>';
    availableResources.forEach(res => {
        resourceOptions += `<option value="${res.id}" data-name="${res.name}" data-unit="${res.unit}">${res.name} (${res.id})</option>`;
    });
    
    resourceItem.innerHTML = `
        <select id="res-select-${resourceCounter}" onchange="onResourceSelect(${resourceCounter})" style="width: 100%;">
            ${resourceOptions}
        </select>
        <input type="text" placeholder="ID ресурса" id="res-id-${resourceCounter}" style="display: none;">
        <input type="text" placeholder="Название" id="res-name-${resourceCounter}">
        <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 5px;">
            <input type="number" placeholder="Количество" value="0" min="0" step="0.1" id="res-qty-${resourceCounter}">
            <select id="res-unit-${resourceCounter}">
                <option value="кг">кг</option>
                <option value="л">л</option>
                <option value="шт">шт</option>
                <option value="кВт·ч">кВт·ч</option>
            </select>
        </div>
        <button class="btn-remove" onclick="removeResource(${resourceCounter})">Удалить</button>
    `;
    
    resourcesList.appendChild(resourceItem);
}

// Обработка выбора ресурса
function onResourceSelect(counter) {
    const select = document.getElementById(`res-select-${counter}`);
    const selectedOption = select.options[select.selectedIndex];
    
    if (selectedOption.value) {
        document.getElementById(`res-id-${counter}`).value = selectedOption.value;
        document.getElementById(`res-name-${counter}`).value = selectedOption.dataset.name;
        document.getElementById(`res-unit-${counter}`).value = selectedOption.dataset.unit;
    }
}

// Удаление ресурса
function removeResource(id) {
    const resourceItem = document.getElementById(`resource-${id}`);
    if (resourceItem) {
        resourceItem.remove();
    }
}

// Добавление оборудования
function addEquipment() {
    equipmentCounter++;
    const equipmentList = document.getElementById('equipment-list');
    
    const equipmentItem = document.createElement('div');
    equipmentItem.className = 'equipment-item';
    equipmentItem.id = `equipment-${equipmentCounter}`;
    
    // Создаем опции для выпадающего списка
    let equipmentOptions = '<option value="">-- Выберите оборудование --</option>';
    availableEquipment.forEach(eq => {
        equipmentOptions += `<option value="${eq.id}" data-name="${eq.name}" data-type="${eq.type}">${eq.name} (${eq.id})</option>`;
    });
    
    equipmentItem.innerHTML = `
        <select id="eq-select-${equipmentCounter}" onchange="onEquipmentSelect(${equipmentCounter})" style="width: 100%;">
            ${equipmentOptions}
        </select>
        <input type="text" placeholder="ID оборудования" id="eq-id-${equipmentCounter}" style="display: none;">
        <input type="text" placeholder="Название" id="eq-name-${equipmentCounter}">
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 5px;">
            <select id="eq-type-${equipmentCounter}">
                <option value="general">Общее</option>
                <option value="reactor">Реактор</option>
                <option value="furnace">Печь</option>
                <option value="fermenter">Ферментер</option>
                <option value="distiller">Дистиллятор</option>
                <option value="extruder">Экструдер</option>
            </select>
            <label style="display: flex; align-items: center; gap: 5px;">
                <input type="checkbox" id="eq-available-${equipmentCounter}" checked>
                Доступно
            </label>
        </div>
        <button class="btn-remove" onclick="removeEquipment(${equipmentCounter})">Удалить</button>
    `;
    
    equipmentList.appendChild(equipmentItem);
}

// Обработка выбора оборудования
function onEquipmentSelect(counter) {
    const select = document.getElementById(`eq-select-${counter}`);
    const selectedOption = select.options[select.selectedIndex];
    
    if (selectedOption.value) {
        document.getElementById(`eq-id-${counter}`).value = selectedOption.value;
        document.getElementById(`eq-name-${counter}`).value = selectedOption.dataset.name;
        document.getElementById(`eq-type-${counter}`).value = selectedOption.dataset.type;
    }
}

// Удаление оборудования
function removeEquipment(id) {
    const equipmentItem = document.getElementById(`equipment-${id}`);
    if (equipmentItem) {
        equipmentItem.remove();
    }
}

// Анализ и создание плана
async function analyze() {
    try {
        // Сбор данных о ресурсах
        const resources = [];
        for (let i = 1; i <= resourceCounter; i++) {
            const resourceItem = document.getElementById(`resource-${i}`);
            if (resourceItem) {
                // Проверяем, выбран ли ресурс из списка или введен вручную
                const select = document.getElementById(`res-select-${i}`);
                const id = select && select.value ? select.value : document.getElementById(`res-id-${i}`).value;
                const name = document.getElementById(`res-name-${i}`).value;
                const quantity = parseFloat(document.getElementById(`res-qty-${i}`).value) || 0;
                const unit = document.getElementById(`res-unit-${i}`).value;
                
                if (id && name && quantity > 0) {
                    // Находим стоимость из каталога
                    const catalogResource = availableResources.find(r => r.id === id);
                    const cost = catalogResource ? catalogResource.default_cost : 0;
                    
                    resources.push({
                        id: id,
                        name: name,
                        unit: unit,
                        quantity: quantity,
                        cost_per_unit: cost
                    });
                }
            }
        }
        
        // Сбор данных об оборудовании
        const equipment = [];
        for (let i = 1; i <= equipmentCounter; i++) {
            const equipmentItem = document.getElementById(`equipment-${i}`);
            if (equipmentItem) {
                // Проверяем, выбрано ли оборудование из списка или введено вручную
                const select = document.getElementById(`eq-select-${i}`);
                const id = select && select.value ? select.value : document.getElementById(`eq-id-${i}`).value;
                const name = document.getElementById(`eq-name-${i}`).value;
                const type = document.getElementById(`eq-type-${i}`).value;
                const available = document.getElementById(`eq-available-${i}`).checked;
                
                if (id && name) {
                    // Находим производительность из каталога
                    const catalogEquipment = availableEquipment.find(e => e.id === id);
                    const capacity = catalogEquipment ? catalogEquipment.capacity : 1;
                    
                    equipment.push({
                        id: id,
                        name: name,
                        type: type,
                        capacity: capacity,
                        available: available,
                        maintenance_time: 0
                    });
                }
            }
        }
        
        const availableTime = parseFloat(document.getElementById('available_time').value) || 0;
        
        // Отправка запроса
        const response = await fetch('/api/analyze', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                resources: resources,
                equipment: equipment,
                available_time: availableTime
            })
        });
        
        const data = await response.json();
        
        if (data.success) {
            displayResults(data);
        } else {
            const msg = data.error || 'Произошла ошибка при анализе';
            logToTestConsole('error', 'Ошибка анализа (API вернул success=false): ' + msg);
            showError(msg);
        }
    } catch (error) {
        const msg = 'Ошибка: ' + error.message;
        logToTestConsole('error', 'Исключение при анализе: ' + (error.message || error));
        showError(msg);
    }
}

// Отображение результатов
function displayResults(data) {
    const resultsSection = document.getElementById('results-section');
    resultsSection.style.display = 'block';
    
    // Отображение доступных рецептов
    displayRecipes(data.available_recipes);
    
    // Отображение планов
    displayPlans(data.plans);
    
    // Отображение визуализации
    displayVisualization(data.plans);
    
    // Прокрутка к результатам
    resultsSection.scrollIntoView({ behavior: 'smooth' });
}

// Отображение рецептов
function displayRecipes(recipes) {
    const recipesList = document.getElementById('recipes-list');
    recipesList.innerHTML = '';
    
    if (recipes.length === 0) {
        recipesList.innerHTML = '<div class="error">Нет доступных рецептов для текущего состояния ресурсов</div>';
        return;
    }
    
    recipes.forEach(recipe => {
        const recipeCard = document.createElement('div');
        recipeCard.className = 'recipe-card';
        
        const requiredResources = Object.entries(recipe.required_resources)
            .map(([id, qty]) => {
                const catalogResource = availableResources.find(r => r.id === id);
                const resourceName = catalogResource ? catalogResource.name : id;
                const resourceUnit = catalogResource ? catalogResource.unit : 'ед.';
                const numericQty = Number(qty || 0);
                return `${resourceName}: ${numericQty.toFixed(2)} ед. (эквивалент: ${numericQty.toFixed(2)} ${resourceUnit})`;
            })
            .join(', ');
        
        const requiredEquipment = Object.entries(recipe.required_equipment)
            .map(([id, hours]) => `${id}: ${hours}ч`)
            .join(', ');
        
        recipeCard.innerHTML = `
            <h4>${recipe.name}</h4>
            <div class="recipe-info">
                <div class="info-item">
                    <strong>Продукт:</strong>
                    <span>${recipe.product_name} (${recipe.product_quantity} ${recipe.product_unit})</span>
                </div>
                <div class="info-item">
                    <strong>Время производства:</strong>
                    <span>${recipe.production_time} часов</span>
                </div>
                <div class="info-item">
                    <strong>Коэффициент успеха:</strong>
                    <span class="success-rate ${getSuccessClass(recipe.success_rate)}">${(recipe.success_rate * 100).toFixed(1)}%</span>
                </div>
                <div class="info-item">
                    <strong>Отходы:</strong>
                    <span>${(recipe.waste_percentage * 100).toFixed(1)}%</span>
                </div>
            </div>
            <div style="margin-top: 15px;">
                <strong>Требуемые ресурсы:</strong> ${requiredResources}
            </div>
            <div style="margin-top: 8px; color: #555;">
                <strong>Эквивалент:</strong> 1 ед. рецепта = ${Number(recipe.product_quantity || 0).toFixed(2)} ${recipe.product_unit} продукта
            </div>
            <div style="margin-top: 10px;">
                <strong>Требуемое оборудование:</strong> ${requiredEquipment}
            </div>
        `;
        
        recipesList.appendChild(recipeCard);
    });
}

// Отображение планов
function displayPlans(plans) {
    const plansList = document.getElementById('plans-list');
    plansList.innerHTML = '';
    
    if (plans.length === 0) {
        plansList.innerHTML = '<div class="error">Не удалось создать планы производства</div>';
        return;
    }
    
    plans.forEach(plan => {
        const planCard = document.createElement('div');
        planCard.className = 'plan-card';
        
        const efficiencyClass = getEfficiencyClass(plan.efficiency);
        const successClass = getSuccessClass(plan.success_probability);
        
        planCard.innerHTML = `
            <h4>${plan.recipe_name}</h4>
            <div class="plan-info">
                <div class="info-item">
                    <strong>Количество партий:</strong>
                    <span>${plan.batches}</span>
                </div>
                <div class="info-item">
                    <strong>Общее время:</strong>
                    <span>${plan.total_time.toFixed(1)} часов</span>
                </div>
                <div class="info-item">
                    <strong>Общая стоимость:</strong>
                    <span>${plan.total_cost.toFixed(2)} руб.</span>
                </div>
                <div class="info-item">
                    <strong>Ожидаемый выход:</strong>
                    <span>${plan.expected_output.toFixed(2)}</span>
                </div>
                <div class="info-item">
                    <strong>Вероятность успеха:</strong>
                    <span class="success-rate ${successClass}">${(plan.success_probability * 100).toFixed(1)}%</span>
                </div>
                <div class="info-item">
                    <strong>Эффективность:</strong>
                    <span class="efficiency-badge ${efficiencyClass}">${plan.efficiency.toFixed(4)}</span>
                </div>
            </div>
        `;
        
        plansList.appendChild(planCard);
    });
}

// Вспомогательные функции
function getSuccessClass(rate) {
    if (rate >= 0.8) return 'success-high';
    if (rate >= 0.5) return 'success-medium';
    return 'success-low';
}

function getEfficiencyClass(efficiency) {
    if (efficiency >= 1.0) return 'efficiency-high';
    if (efficiency >= 0.5) return 'efficiency-medium';
    return 'efficiency-low';
}

function showError(message) {
    const resultsSection = document.getElementById('results-section');
    resultsSection.style.display = 'block';
    document.getElementById('recipes-list').innerHTML = `<div class="error">${message}</div>`;
    document.getElementById('plans-list').innerHTML = '';
    // Дублируем в тестовую консоль, чтобы все UI‑ошибки были собраны в одном месте
    logToTestConsole('error', 'UI ошибка: ' + message);
}

function showTab(tabName) {
    // Скрыть все вкладки
    document.querySelectorAll('.tab-content').forEach(tab => {
        tab.classList.remove('active');
    });
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    
    // Показать выбранную вкладку
    const tabElement = document.getElementById(`${tabName}-tab`);
    if (tabElement) {
        tabElement.classList.add('active');
    }
    
    // Активировать кнопку
    event.target.classList.add('active');
}

// Отображение визуализации
function displayVisualization(plans) {
    const container = document.getElementById('visualization-container');
    container.innerHTML = '';
    
    if (!plans || plans.length === 0) {
        container.innerHTML = '<div class="no-results">Нет данных для визуализации</div>';
        return;
    }
    
    // График эффективности
    const efficiencyChart = document.createElement('div');
    efficiencyChart.className = 'chart-container';
    efficiencyChart.innerHTML = '<h3>Эффективность планов</h3><canvas id="efficiencyChart"></canvas>';
    container.appendChild(efficiencyChart);
    
    // График стоимости и выхода
    const costChart = document.createElement('div');
    costChart.className = 'chart-container';
    costChart.innerHTML = '<h3>Стоимость vs Ожидаемый выход</h3><canvas id="costChart"></canvas>';
    container.appendChild(costChart);
    
    // График времени производства
    const timeChart = document.createElement('div');
    timeChart.className = 'chart-container';
    timeChart.innerHTML = '<h3>Время производства по планам</h3><canvas id="timeChart"></canvas>';
    container.appendChild(timeChart);
    
    // Диаграмма распределения ресурсов
    const resourcesChart = document.createElement('div');
    resourcesChart.className = 'chart-container';
    resourcesChart.innerHTML = '<h3>Распределение по категориям</h3><canvas id="resourcesChart"></canvas>';
    container.appendChild(resourcesChart);
    
    // Создание графиков
    setTimeout(() => {
        createEfficiencyChart(plans);
        createCostChart(plans);
        createTimeChart(plans);
        createResourcesChart(plans);
    }, 100);
}

// График эффективности
function createEfficiencyChart(plans) {
    const ctx = document.getElementById('efficiencyChart');
    if (!ctx) return;
    
    new Chart(ctx, {
        type: 'bar',
        data: {
            labels: plans.map(p => p.recipe_name.substring(0, 30)),
            datasets: [{
                label: 'Эффективность',
                data: plans.map(p => p.efficiency),
                backgroundColor: plans.map((p, i) => {
                    if (p.efficiency >= 1.0) return 'rgba(40, 167, 69, 0.8)';
                    if (p.efficiency >= 0.5) return 'rgba(255, 193, 7, 0.8)';
                    return 'rgba(220, 53, 69, 0.8)';
                }),
                borderColor: plans.map((p, i) => {
                    if (p.efficiency >= 1.0) return 'rgba(40, 167, 69, 1)';
                    if (p.efficiency >= 0.5) return 'rgba(255, 193, 7, 1)';
                    return 'rgba(220, 53, 69, 1)';
                }),
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            scales: {
                y: {
                    beginAtZero: true,
                    title: {
                        display: true,
                        text: 'Эффективность'
                    }
                }
            },
            plugins: {
                legend: {
                    display: false
                }
            }
        }
    });
}

// График стоимости и выхода
function createCostChart(plans) {
    const ctx = document.getElementById('costChart');
    if (!ctx) return;
    
    new Chart(ctx, {
        type: 'scatter',
        data: {
            datasets: [{
                label: 'Планы производства',
                data: plans.map(p => ({
                    x: p.total_cost,
                    y: p.expected_output
                })),
                backgroundColor: 'rgba(102, 126, 234, 0.6)',
                borderColor: 'rgba(102, 126, 234, 1)',
                pointRadius: 8,
                pointHoverRadius: 10
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            scales: {
                x: {
                    title: {
                        display: true,
                        text: 'Общая стоимость (руб.)'
                    }
                },
                y: {
                    title: {
                        display: true,
                        text: 'Ожидаемый выход'
                    }
                }
            },
            plugins: {
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const plan = plans[context.dataIndex];
                            return `${plan.recipe_name}: ${plan.expected_output.toFixed(2)} единиц за ${plan.total_cost.toFixed(2)} руб.`;
                        }
                    }
                }
            }
        }
    });
}

// График времени производства
function createTimeChart(plans) {
    const ctx = document.getElementById('timeChart');
    if (!ctx) return;
    
    new Chart(ctx, {
        type: 'line',
        data: {
            labels: plans.map(p => p.recipe_name.substring(0, 20)),
            datasets: [{
                label: 'Время производства (часы)',
                data: plans.map(p => p.total_time),
                borderColor: 'rgba(118, 75, 162, 1)',
                backgroundColor: 'rgba(118, 75, 162, 0.2)',
                tension: 0.4,
                fill: true
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            scales: {
                y: {
                    beginAtZero: true,
                    title: {
                        display: true,
                        text: 'Время (часы)'
                    }
                }
            }
        }
    });
}

// Диаграмма распределения ресурсов
function createResourcesChart(plans) {
    const ctx = document.getElementById('resourcesChart');
    if (!ctx) return;
    
    // Группируем по категориям (упрощенно)
    const categories = {};
    plans.forEach(plan => {
        const category = plan.recipe_name.includes('сталь') || plan.recipe_name.includes('алюминий') || plan.recipe_name.includes('чугун') ? 'Металлургия' :
                        plan.recipe_name.includes('этанол') || plan.recipe_name.includes('пластик') ? 'Биохимия' :
                        plan.recipe_name.includes('аммиак') || plan.recipe_name.includes('кислота') ? 'Химия' : 'Прочее';
        
        if (!categories[category]) {
            categories[category] = 0;
        }
        categories[category] += plan.expected_output;
    });
    
    new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: Object.keys(categories),
            datasets: [{
                data: Object.values(categories),
                backgroundColor: [
                    'rgba(102, 126, 234, 0.8)',
                    'rgba(118, 75, 162, 0.8)',
                    'rgba(40, 167, 69, 0.8)',
                    'rgba(255, 193, 7, 0.8)'
                ],
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
                legend: {
                    position: 'bottom'
                }
            }
        }
    });
}

