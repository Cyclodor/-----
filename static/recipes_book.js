// Глобальные переменные
let allRecipes = [];
let filteredRecipes = [];
let testResourceCounter = 0;
let testEquipmentCounter = 0;
let currentRecipeId = null;
let currentVariantIndex = null;
let availableResources = [];
let availableEquipment = [];

// Инициализация при загрузке страницы
document.addEventListener('DOMContentLoaded', async function() {
    await loadCatalogs();
    await loadRecipes();
    
    // Настройка фильтров
    document.getElementById('category-filter').addEventListener('change', filterRecipes);
    document.getElementById('search-filter').addEventListener('input', filterRecipes);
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
    }
}

// Загрузка рецептов
async function loadRecipes() {
    try {
        const response = await fetch('/api/recipes');
        const data = await response.json();
        
        if (data.success) {
            allRecipes = data.recipes;
            filteredRecipes = allRecipes;
            displayRecipes();
        }
    } catch (error) {
        console.error('Ошибка загрузки рецептов:', error);
    }
}

// Фильтрация рецептов
function filterRecipes() {
    const category = document.getElementById('category-filter').value;
    const search = document.getElementById('search-filter').value.toLowerCase();
    
    filteredRecipes = allRecipes.filter(recipe => {
        const matchCategory = !category || recipe.category === category;
        const matchSearch = !search || 
            recipe.name.toLowerCase().includes(search) ||
            recipe.product_name.toLowerCase().includes(search) ||
            (recipe.description && recipe.description.toLowerCase().includes(search));
        
        return matchCategory && matchSearch;
    });
    
    displayRecipes();
}

// Отображение рецептов
function displayRecipes() {
    const container = document.getElementById('recipes-container');
    container.innerHTML = '';
    
    if (filteredRecipes.length === 0) {
        container.innerHTML = '<div class="no-results">Рецепты не найдены</div>';
        return;
    }
    
    filteredRecipes.forEach(recipe => {
        const recipeCard = document.createElement('div');
        recipeCard.className = 'recipe-card-large';
        
        const variantsHtml = recipe.variants && recipe.variants.length > 0
            ? `<div class="variants-info">
                <strong>Варианты:</strong> ${recipe.variants.map(v => v.name).join(', ')}
               </div>`
            : '';
        
        recipeCard.innerHTML = `
            <div class="recipe-header">
                <h3>${recipe.name}</h3>
                <span class="category-badge category-${recipe.category}">${recipe.category}</span>
            </div>
            <div class="recipe-body">
                <p class="recipe-description">${recipe.description || 'Описание отсутствует'}</p>
                <div class="recipe-info-grid">
                    <div class="info-item">
                        <strong>Продукт:</strong> ${recipe.product_name} (${recipe.product_quantity} ${recipe.product_unit})
                    </div>
                    <div class="info-item">
                        <strong>Время:</strong> ${recipe.production_time} часов
                    </div>
                    <div class="info-item">
                        <strong>Успешность:</strong> <span class="success-rate ${getSuccessClass(recipe.success_rate)}">${(recipe.success_rate * 100).toFixed(1)}%</span>
                    </div>
                    <div class="info-item">
                        <strong>Отходы:</strong> ${(recipe.waste_percentage * 100).toFixed(1)}%
                    </div>
                </div>
                <div class="recipe-resources">
                    <strong>Требуемые ресурсы:</strong>
                    <ul>
                        ${Object.entries(recipe.required_resources).map(([id, qty]) => 
                            `<li>${getResourceName(id)}: ${qty} ${getResourceUnit(id)}</li>`
                        ).join('')}
                    </ul>
                </div>
                <div class="recipe-equipment">
                    <strong>Требуемое оборудование:</strong>
                    <ul>
                        ${Object.entries(recipe.required_equipment).map(([id, hours]) => 
                            `<li>${getEquipmentName(id)}: ${hours} часов</li>`
                        ).join('')}
                    </ul>
                </div>
                ${variantsHtml}
                <button class="btn btn-primary" onclick="openTestModal('${recipe.id}')">Протестировать рецепт</button>
            </div>
        `;
        
        container.appendChild(recipeCard);
    });
}

// Получение названия ресурса
function getResourceName(id) {
    const resource = availableResources.find(r => r.id === id);
    return resource ? resource.name : id;
}

// Получение единицы измерения ресурса
function getResourceUnit(id) {
    const resource = availableResources.find(r => r.id === id);
    return resource ? resource.unit : 'шт';
}

// Получение названия оборудования
function getEquipmentName(id) {
    const equipment = availableEquipment.find(e => e.id === id);
    return equipment ? equipment.name : id;
}

// Открытие модального окна для тестирования
function openTestModal(recipeId) {
    currentRecipeId = recipeId;
    currentVariantIndex = null;
    
    const recipe = allRecipes.find(r => r.id === recipeId);
    if (!recipe) return;
    
    document.getElementById('modal-recipe-name').textContent = `Тестирование: ${recipe.name}`;
    
    // Отображение вариантов
    const variantsList = document.getElementById('variants-list');
    variantsList.innerHTML = '';
    
    // Базовый вариант
    const baseVariant = document.createElement('div');
    baseVariant.className = 'variant-option';
    baseVariant.innerHTML = `
        <label>
            <input type="radio" name="variant" value="-1" checked onchange="selectVariant(-1)">
            Стандартный
        </label>
    `;
    variantsList.appendChild(baseVariant);
    
    // Варианты пропорций
    if (recipe.variants && recipe.variants.length > 0) {
        recipe.variants.forEach((variant, index) => {
            const variantOption = document.createElement('div');
            variantOption.className = 'variant-option';
            variantOption.innerHTML = `
                <label>
                    <input type="radio" name="variant" value="${index}" onchange="selectVariant(${index})">
                    ${variant.name}
                </label>
            `;
            variantsList.appendChild(variantOption);
        });
    }
    
    // Очистка и инициализация формы тестирования
    document.getElementById('test-results').innerHTML = '';
    rebuildTestInputsForSelectedVariant();
    
    document.getElementById('test-modal').style.display = 'block';
}

// Закрытие модального окна
function closeTestModal() {
    document.getElementById('test-modal').style.display = 'none';
}

// Выбор варианта
function selectVariant(index) {
    currentVariantIndex = index === -1 ? null : index;
    rebuildTestInputsForSelectedVariant();
}

function rebuildTestInputsForSelectedVariant() {
    if (!currentRecipeId) return;
    const recipe = allRecipes.find(r => r.id === currentRecipeId);
    if (!recipe) return;
    
    const selectedVariant = (currentVariantIndex !== null && recipe.variants && recipe.variants[currentVariantIndex])
        ? recipe.variants[currentVariantIndex]
        : null;
    
    const resourcesToUse = selectedVariant ? selectedVariant.required_resources : recipe.required_resources;
    const productionTimeToUse = selectedVariant
        ? recipe.production_time * (selectedVariant.production_time_multiplier || 1)
        : recipe.production_time;
    const successRateToUse = selectedVariant ? selectedVariant.success_rate : recipe.success_rate;
    const wasteToUse = selectedVariant ? selectedVariant.waste_percentage : recipe.waste_percentage;
    
    const titleSuffix = selectedVariant ? ` (${selectedVariant.name})` : '';
    document.getElementById('modal-recipe-name').textContent = `Тестирование: ${recipe.name}${titleSuffix}`;
    
    document.getElementById('test-resources-list').innerHTML = '';
    document.getElementById('test-equipment-list').innerHTML = '';
    document.getElementById('test-results').innerHTML = '';
    testResourceCounter = 0;
    testEquipmentCounter = 0;
    
    Object.entries(resourcesToUse || {}).forEach(([resourceId, qty]) => {
        addTestResource(resourceId, qty);
    });
    
    Object.keys(recipe.required_equipment || {}).forEach(equipmentId => {
        addTestEquipment(equipmentId);
    });
    
    const summary = document.getElementById('variant-summary');
    if (summary) {
        summary.innerHTML = `
            <strong>Параметры варианта:</strong>
            Время: ${Number(productionTimeToUse || 0).toFixed(2)} ч,
            Успешность: ${(Number(successRateToUse || 0) * 100).toFixed(1)}%,
            Отходы: ${(Number(wasteToUse || 0) * 100).toFixed(1)}%
        `;
    }
}

// Добавление ресурса для тестирования
function addTestResource(resourceId = null, quantity = 0) {
    testResourceCounter++;
    const resourcesList = document.getElementById('test-resources-list');
    
    const resourceItem = document.createElement('div');
    resourceItem.className = 'resource-item';
    resourceItem.id = `test-resource-${testResourceCounter}`;
    
    let resourceOptions = '<option value="">-- Выберите ресурс --</option>';
    availableResources.forEach(res => {
        const selected = resourceId && res.id === resourceId ? 'selected' : '';
        resourceOptions += `<option value="${res.id}" data-name="${res.name}" data-unit="${res.unit}" ${selected}>${res.name} (${res.id})</option>`;
    });
    
    resourceItem.innerHTML = `
        <select id="test-res-select-${testResourceCounter}" onchange="onTestResourceSelect(${testResourceCounter})">
            ${resourceOptions}
        </select>
        <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 5px;">
            <input type="number" placeholder="Количество" value="${Number(quantity || 0)}" min="0" step="0.1" id="test-res-qty-${testResourceCounter}">
            <select id="test-res-unit-${testResourceCounter}">
                <option value="кг">кг</option>
                <option value="л">л</option>
                <option value="шт">шт</option>
                <option value="кВт·ч">кВт·ч</option>
            </select>
        </div>
        <button class="btn-remove" onclick="removeTestResource(${testResourceCounter})">Удалить</button>
    `;
    
    resourcesList.appendChild(resourceItem);
    
    if (resourceId) {
        const resource = availableResources.find(r => r.id === resourceId);
        if (resource) {
            const unitSelect = document.getElementById(`test-res-unit-${testResourceCounter}`);
            if (unitSelect) {
                unitSelect.value = resource.unit;
            }
        }
    }
}

// Обработка выбора ресурса для тестирования
function onTestResourceSelect(counter) {
    const select = document.getElementById(`test-res-select-${counter}`);
    const selectedOption = select.options[select.selectedIndex];
    
    if (selectedOption.value) {
        document.getElementById(`test-res-unit-${counter}`).value = selectedOption.dataset.unit;
    }
}

// Удаление ресурса для тестирования
function removeTestResource(id) {
    const resourceItem = document.getElementById(`test-resource-${id}`);
    if (resourceItem) {
        resourceItem.remove();
    }
}

// Добавление оборудования для тестирования
function addTestEquipment(equipmentId = null) {
    testEquipmentCounter++;
    const equipmentList = document.getElementById('test-equipment-list');
    
    const equipmentItem = document.createElement('div');
    equipmentItem.className = 'equipment-item';
    equipmentItem.id = `test-equipment-${testEquipmentCounter}`;
    
    let equipmentOptions = '<option value="">-- Выберите оборудование --</option>';
    availableEquipment.forEach(eq => {
        const selected = equipmentId && eq.id === equipmentId ? 'selected' : '';
        equipmentOptions += `<option value="${eq.id}" data-name="${eq.name}" data-type="${eq.type}" ${selected}>${eq.name} (${eq.id})</option>`;
    });
    
    equipmentItem.innerHTML = `
        <select id="test-eq-select-${testEquipmentCounter}" onchange="onTestEquipmentSelect(${testEquipmentCounter})">
            ${equipmentOptions}
        </select>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 5px;">
            <select id="test-eq-type-${testEquipmentCounter}">
                <option value="general">Общее</option>
                <option value="reactor">Реактор</option>
                <option value="furnace">Печь</option>
                <option value="fermenter">Ферментер</option>
                <option value="distiller">Дистиллятор</option>
                <option value="extruder">Экструдер</option>
            </select>
            <label style="display: flex; align-items: center; gap: 5px;">
                <input type="checkbox" id="test-eq-available-${testEquipmentCounter}" checked>
                Доступно
            </label>
        </div>
        <button class="btn-remove" onclick="removeTestEquipment(${testEquipmentCounter})">Удалить</button>
    `;
    
    equipmentList.appendChild(equipmentItem);
    
    if (equipmentId) {
        const equipment = availableEquipment.find(e => e.id === equipmentId);
        if (equipment) {
            const typeSelect = document.getElementById(`test-eq-type-${testEquipmentCounter}`);
            if (typeSelect) {
                typeSelect.value = equipment.type;
            }
        }
    }
}

// Обработка выбора оборудования для тестирования
function onTestEquipmentSelect(counter) {
    const select = document.getElementById(`test-eq-select-${counter}`);
    const selectedOption = select.options[select.selectedIndex];
    
    if (selectedOption.value) {
        document.getElementById(`test-eq-type-${counter}`).value = selectedOption.dataset.type;
    }
}

// Удаление оборудования для тестирования
function removeTestEquipment(id) {
    const equipmentItem = document.getElementById(`test-equipment-${id}`);
    if (equipmentItem) {
        equipmentItem.remove();
    }
}

// Тестирование рецепта
async function testRecipe() {
    try {
        // Сбор данных о ресурсах
        const resources = [];
        for (let i = 1; i <= testResourceCounter; i++) {
            const resourceItem = document.getElementById(`test-resource-${i}`);
            if (resourceItem) {
                const select = document.getElementById(`test-res-select-${i}`);
                const selectedOption = select ? select.options[select.selectedIndex] : null;
                const id = selectedOption && selectedOption.value ? selectedOption.value : '';
                const name = selectedOption && selectedOption.dataset && selectedOption.dataset.name
                    ? selectedOption.dataset.name
                    : (id ? getResourceName(id) : '');
                const quantity = parseFloat(document.getElementById(`test-res-qty-${i}`).value) || 0;
                const unit = document.getElementById(`test-res-unit-${i}`).value;
                
                if (id && name && quantity > 0) {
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
        for (let i = 1; i <= testEquipmentCounter; i++) {
            const equipmentItem = document.getElementById(`test-equipment-${i}`);
            if (equipmentItem) {
                const select = document.getElementById(`test-eq-select-${i}`);
                const selectedOption = select ? select.options[select.selectedIndex] : null;
                const id = selectedOption && selectedOption.value ? selectedOption.value : '';
                const name = selectedOption && selectedOption.dataset && selectedOption.dataset.name
                    ? selectedOption.dataset.name
                    : (id ? getEquipmentName(id) : '');
                const type = document.getElementById(`test-eq-type-${i}`).value;
                const available = document.getElementById(`test-eq-available-${i}`).checked;
                
                if (id && name) {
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
        
        const availableTime = parseFloat(document.getElementById('test-time').value) || 0;
        
        // Отправка запроса
        const response = await fetch('/api/test-recipe', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                recipe_id: currentRecipeId,
                variant_index: currentVariantIndex,
                resources: resources,
                equipment: equipment,
                available_time: availableTime
            })
        });
        
        const data = await response.json();
        
        if (data.success) {
            displayTestResults(data);
        } else {
            showTestError(data.error || 'Произошла ошибка при тестировании');
        }
    } catch (error) {
        showTestError('Ошибка: ' + error.message);
    }
}

// Отображение результатов тестирования
function displayTestResults(data) {
    const resultsDiv = document.getElementById('test-results');
    
    if (!data.can_produce) {
        resultsDiv.innerHTML = `
            <div class="error">
                <h4>❌ Производство невозможно</h4>
                <p>Недостаточно ресурсов, оборудования или времени для производства по данному рецепту.</p>
            </div>
        `;
        return;
    }
    
    const plan = data.plan;
    const efficiencyClass = getEfficiencyClass(plan.efficiency);
    const successClass = getSuccessClass(plan.success_probability);
    
    resultsDiv.innerHTML = `
        <div class="test-results-success">
            <h4>✅ Производство возможно!</h4>
            <div class="plan-info">
                <div class="info-item">
                    <strong>Количество партий:</strong> ${plan.batches}
                </div>
                <div class="info-item">
                    <strong>Общее время:</strong> ${plan.total_time.toFixed(1)} часов
                </div>
                <div class="info-item">
                    <strong>Общая стоимость:</strong> ${plan.total_cost.toFixed(2)} руб.
                </div>
                <div class="info-item">
                    <strong>Ожидаемый выход:</strong> ${plan.expected_output.toFixed(2)}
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
        </div>
    `;
}

// Показать ошибку тестирования
function showTestError(message) {
    const resultsDiv = document.getElementById('test-results');
    resultsDiv.innerHTML = `<div class="error">${message}</div>`;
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

// Закрытие модального окна при клике вне его
window.onclick = function(event) {
    const modal = document.getElementById('test-modal');
    if (event.target === modal) {
        closeTestModal();
    }
}















