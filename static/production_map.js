// Глобальные переменные
let facilities = [];
let connections = [];
let facilityCounter = 0;
let isSimulationRunning = false;
let simulationInterval = null;
let connectionMode = false;
let powerMode = false;
let deleteMode = false;
let moveMode = false;
let mapViewMode = 'grid'; // 'grid' (детальная сетка) или 'schematic' (схематический вид)
let isFullScreenMap = false;
let selectedFacility = null;
let connectionSource = null;
let powerSource = null;
let draggedFacility = null;
let dragOffset = { x: 0, y: 0 };
let dragStartPos = null; // начальная позиция структуры при начале перетаскивания
let lastRightClickTime = 0; // для определения двойного правого клика
let lastRightClickFacilityId = null;
let contextMenu = null;
let powerConnections = [];
// Для рисования конвееров мышью
let isDrawingConnection = false;
let connectionDragSource = null; // { facilityId, portType, portIndex }
let tempConnectionPath = null;
let connectionPathPoints = []; // Массив точек для пути конвеера [{x, y}, ...]
let isRepairingConnection = false;
let repairDragSource = null; // { connectionId, segmentIndex, endpointType }
// Для рисования электрических цепей мышью
let isDrawingPowerConnection = false;
let powerConnectionSource = null; // { facilityId }
let tempPowerConnectionPath = null;
let powerConnectionPathPoints = []; // Массив точек для пути электрической цепи [{x, y}, ...]
let blueprints = [];
// Кэш для часто используемых DOM элементов
let cachedElements = {
    mapContainer: null,
    resourceSvg: null,
    powerSvg: null
};
// Дебаунсинг для updateConnections
let updateConnectionsTimeout = null;
let lastUpdateConnectionsTime = 0;
const UPDATE_CONNECTIONS_THROTTLE = 100; // Минимум 100мс между обновлениями
// Ограничение количества одновременных анимаций
let activeAnimations = new Set();
const MAX_CONCURRENT_ANIMATIONS = 20;

// Запоминаем размеры контейнера карты, чтобы корректно масштабировать пути при изменении размеров
let lastSavedMapWidth = null;
let lastSavedMapHeight = null;
let mapResizeTimeout = null;
const VALID_CONVEYOR_ELEMENT_TYPES = new Set(['bridge', 'splitter']);

// Настройки детальной сетки
const GRID_COLS = 32;
const GRID_ROWS = 18;

function snapPercentToGrid(xPercent, yPercent) {
    const stepX = 100 / GRID_COLS;
    const stepY = 100 / GRID_ROWS;
    const snappedX = Math.round(xPercent / stepX) * stepX;
    const snappedY = Math.round(yPercent / stepY) * stepY;
    return {
        x: Math.max(0, Math.min(100, snappedX)),
        y: Math.max(0, Math.min(100, snappedY))
    };
}

function snapPixelsToGrid(x, y, mapRect) {
    const stepX = mapRect.width / GRID_COLS;
    const stepY = mapRect.height / GRID_ROWS;
    const snappedX = Math.round(x / stepX) * stepX;
    const snappedY = Math.round(y / stepY) * stepY;
    return {
        x: snappedX,
        y: snappedY
    };
}

function setMapViewMode(mode) {
    if (mode !== 'grid' && mode !== 'schematic') return;
    mapViewMode = mode;
    
    const mapContainer = document.getElementById('map-container');
    if (mapContainer) {
        mapContainer.classList.toggle('grid-view', mode === 'grid');
        mapContainer.classList.toggle('schematic-view', mode === 'schematic');
    }
    
    const gridBtn = document.getElementById('map-view-grid-btn');
    const schematicBtn = document.getElementById('map-view-schematic-btn');
    if (gridBtn && schematicBtn) {
        gridBtn.classList.toggle('active', mode === 'grid');
        schematicBtn.classList.toggle('active', mode === 'schematic');
    }
    
    // Перерисовываем связи, чтобы они корректно смотрелись в новом режиме
    try {
        updateConnections();
    } catch (e) {
        console.warn('Не удалось обновить связи при смене режима карты:', e);
    }
}

function toggleFullScreenMap() {
    const mapContainer = document.getElementById('map-container');
    const btn = document.getElementById('fullscreen-map-btn');
    
    if (!mapContainer || !btn) return;
    
    isFullScreenMap = !isFullScreenMap;
    mapContainer.classList.toggle('fullscreen', isFullScreenMap);
    document.body.classList.toggle('map-fullscreen-active', isFullScreenMap);
    
    btn.textContent = isFullScreenMap ? '🖥️ Выйти из полноэкранного режима' : '🖥️ На весь экран';
    
    // При смене размера контейнера пересчитываем связи
    try {
        handleMapResize();
    } catch (e) {
        console.warn('Ошибка при перерасчете карты после смены полноэкранного режима:', e);
    }
}

function resolveConveyorElementType(rawType, facilityType) {
    if (VALID_CONVEYOR_ELEMENT_TYPES.has(rawType)) {
        return rawType;
    }
    if (facilityType === 'conveyor_bridge') {
        return 'bridge';
    }
    if (facilityType === 'conveyor_splitter') {
        return 'splitter';
    }
    return null;
}

function clearConveyorElementsFromDom() {
    const mapContainer = document.getElementById('map-container');
    if (!mapContainer) return;
    mapContainer.querySelectorAll('.conveyor-element').forEach(el => el.remove());
    mapContainer.querySelectorAll('.conveyor-element-port').forEach(el => el.remove());
}

function getConnectionAnchorPoints(connection, mapContainer) {
    const fromFacility = facilities.find(f => f.id === connection.from);
    const toFacility = facilities.find(f => f.id === connection.to);
    if (!fromFacility || !toFacility) return null;
    
    const fromElement = document.getElementById(fromFacility.id);
    const toElement = document.getElementById(toFacility.id);
    if (!fromElement || !toElement) return null;
    
    const mapRectAbs = mapContainer.getBoundingClientRect();
    
    const fromMaxPort = (fromFacility.type === 'hub') ? 4 : 2;
    const toMaxPort = (toFacility.type === 'hub') ? 4 : 2;
    
    const fromPortIndex = typeof connection.fromPortIndex === 'number'
        ? connection.fromPortIndex
        : Math.min(0, fromMaxPort);
    const toPortIndex = typeof connection.toPortIndex === 'number'
        ? connection.toPortIndex
        : Math.min(0, toMaxPort);
    
    const fromPort = fromElement.querySelector(`.facility-port.output-port[data-port-index="${fromPortIndex}"]`);
    const toPort = toElement.querySelector(`.facility-port.input-port[data-port-index="${toPortIndex}"]`);
    
    if (fromPort && toPort) {
        const fromPortRect = fromPort.getBoundingClientRect();
        const toPortRect = toPort.getBoundingClientRect();
        return {
            start: {
                x: fromPortRect.left - mapRectAbs.left + fromPortRect.width / 2,
                y: fromPortRect.top - mapRectAbs.top + fromPortRect.height / 2
            },
            end: {
                x: toPortRect.left - mapRectAbs.left + toPortRect.width / 2,
                y: toPortRect.top - mapRectAbs.top + toPortRect.height / 2
            }
        };
    }
    
    // Fallback: соединяем центры структур
    const fromRect = fromElement.getBoundingClientRect();
    const toRect = toElement.getBoundingClientRect();
    return {
        start: {
            x: fromRect.left - mapRectAbs.left + fromRect.width / 2,
            y: fromRect.top - mapRectAbs.top + fromRect.height / 2
        },
        end: {
            x: toRect.left - mapRectAbs.left + toRect.width / 2,
            y: toRect.top - mapRectAbs.top + toRect.height / 2
        }
    };
}

function buildAutoSegmentedPath(connection, mapContainer, segmentLength = 90) {
    const anchors = getConnectionAnchorPoints(connection, mapContainer);
    if (!anchors) return null;
    
    const start = anchors.start;
    const end = anchors.end;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance < 1) {
        return [start, end];
    }
    
    const steps = Math.max(1, Math.ceil(distance / segmentLength));
    const points = [];
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        points.push({
            x: start.x + dx * t,
            y: start.y + dy * t
        });
    }
    return points;
}

function findNearestSegmentIndex(pathPoints, x, y, deletedSegments = null) {
    if (!Array.isArray(pathPoints) || pathPoints.length < 2) return -1;
    const deleted = new Set(Array.isArray(deletedSegments) ? deletedSegments : []);
    let nearestIndex = -1;
    let nearestDistance = Infinity;
    
    for (let i = 0; i < pathPoints.length - 1; i++) {
        if (deleted.has(i)) continue;
        const p1 = pathPoints[i];
        const p2 = pathPoints[i + 1];
        const distance = pointToLineSegmentDistance(x, y, p1.x, p1.y, p2.x, p2.y);
        if (distance < nearestDistance) {
            nearestDistance = distance;
            nearestIndex = i;
        }
    }
    
    return nearestIndex;
}

function buildPathDataWithDeletedSegments(pathPoints, deletedSegments) {
    if (!Array.isArray(pathPoints) || pathPoints.length < 2) return '';
    
    const deleted = new Set(Array.isArray(deletedSegments) ? deletedSegments : []);
    let d = '';
    let isDrawingSubPath = false;
    
    for (let i = 0; i < pathPoints.length - 1; i++) {
        if (deleted.has(i)) {
            isDrawingSubPath = false;
            continue;
        }
        const from = pathPoints[i];
        const to = pathPoints[i + 1];
        if (!isDrawingSubPath) {
            d += `M ${from.x} ${from.y} `;
            isDrawingSubPath = true;
        }
        d += `L ${to.x} ${to.y} `;
    }
    
    return d.trim();
}

function isConnectionPathBroken(connection) {
    return Array.isArray(connection.deletedSegments) && connection.deletedSegments.length > 0;
}

function findNearestBrokenEndpointForConnection(connection, x, y, maxDistance = 22) {
    if (!connection || !Array.isArray(connection.pathPoints) || connection.pathPoints.length < 2) {
        return null;
    }
    if (!Array.isArray(connection.deletedSegments) || connection.deletedSegments.length === 0) {
        return null;
    }
    
    let nearest = null;
    let nearestDistance = Infinity;
    
    connection.deletedSegments.forEach((segmentIndex) => {
        const startPoint = connection.pathPoints[segmentIndex];
        const endPoint = connection.pathPoints[segmentIndex + 1];
        if (!startPoint || !endPoint) return;
        
        const candidates = [
            { point: startPoint, endpointType: 'start', segmentIndex },
            { point: endPoint, endpointType: 'end', segmentIndex }
        ];
        
        candidates.forEach((candidate) => {
            const dx = candidate.point.x - x;
            const dy = candidate.point.y - y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            if (distance < nearestDistance && distance <= maxDistance) {
                nearestDistance = distance;
                nearest = candidate;
            }
        });
    });
    
    return nearest;
}

function resolveRepairEndpointFromLoosePoint(connection, x, y, maxEndpointDistance = 28, maxAdjacentSegmentDistance = 24) {
    const directEndpoint = findNearestBrokenEndpointForConnection(connection, x, y, maxEndpointDistance);
    if (directEndpoint) return directEndpoint;
    
    if (!connection || !Array.isArray(connection.pathPoints) || connection.pathPoints.length < 2) {
        return null;
    }
    if (!Array.isArray(connection.deletedSegments) || connection.deletedSegments.length === 0) {
        return null;
    }
    
    const deletedSet = new Set(connection.deletedSegments);
    let nearest = null;
    let nearestDistance = Infinity;
    
    connection.deletedSegments.forEach((segmentIndex) => {
        const startPoint = connection.pathPoints[segmentIndex];
        const endPoint = connection.pathPoints[segmentIndex + 1];
        if (!startPoint || !endPoint) return;
        
        const candidateAdjacentSegments = [];
        
        // Для конца "start" соседний живой сегмент слева: [segmentIndex - 1]
        if (segmentIndex - 1 >= 0 && !deletedSet.has(segmentIndex - 1)) {
            candidateAdjacentSegments.push({
                endpointType: 'start',
                segmentIndex,
                p1: connection.pathPoints[segmentIndex - 1],
                p2: connection.pathPoints[segmentIndex]
            });
        }
        // Для конца "end" соседний живой сегмент справа: [segmentIndex + 1]
        if (segmentIndex + 1 < connection.pathPoints.length - 1 && !deletedSet.has(segmentIndex + 1)) {
            candidateAdjacentSegments.push({
                endpointType: 'end',
                segmentIndex,
                p1: connection.pathPoints[segmentIndex + 1],
                p2: connection.pathPoints[segmentIndex + 2]
            });
        }
        
        candidateAdjacentSegments.forEach((candidate) => {
            if (!candidate.p1 || !candidate.p2) return;
            const distance = pointToLineSegmentDistance(x, y, candidate.p1.x, candidate.p1.y, candidate.p2.x, candidate.p2.y);
            if (distance < nearestDistance && distance <= maxAdjacentSegmentDistance) {
                nearestDistance = distance;
                nearest = {
                    segmentIndex: candidate.segmentIndex,
                    endpointType: candidate.endpointType,
                    point: candidate.endpointType === 'start' ? startPoint : endPoint
                };
            }
        });
    });
    
    return nearest;
}

function startConnectionRepairDraw(e, connection, endpointInfo) {
    const mapContainer = document.getElementById('map-container');
    const resourceSvg = document.getElementById('resource-connections');
    if (!mapContainer || !resourceSvg || !endpointInfo || !endpointInfo.point) return;
    
    isRepairingConnection = true;
    repairDragSource = {
        connectionId: connection.id,
        segmentIndex: endpointInfo.segmentIndex,
        endpointType: endpointInfo.endpointType
    };
    
    const startPoint = endpointInfo.point;
    connectionPathPoints = [{ x: startPoint.x, y: startPoint.y }];
    
    tempConnectionPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    tempConnectionPath.setAttribute('stroke', '#4caf50');
    tempConnectionPath.setAttribute('stroke-width', '4');
    tempConnectionPath.setAttribute('fill', 'none');
    tempConnectionPath.setAttribute('stroke-dasharray', '8,5');
    tempConnectionPath.dataset.tempRepair = '1';
    resourceSvg.appendChild(tempConnectionPath);
    
    const mapRect = mapContainer.getBoundingClientRect();
    
    const onMove = (ev) => {
        if (!isRepairingConnection || !tempConnectionPath || connectionPathPoints.length === 0) return;
        const x = ev.clientX - mapRect.left;
        const y = ev.clientY - mapRect.top;
        const start = connectionPathPoints[0];
        tempConnectionPath.setAttribute('d', `M ${start.x} ${start.y} L ${x} ${y}`);
    };
    
    const onUp = (ev) => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        
        if (tempConnectionPath) {
            tempConnectionPath.remove();
            tempConnectionPath = null;
        }
        
        if (!isRepairingConnection || !repairDragSource) {
            isRepairingConnection = false;
            repairDragSource = null;
            connectionPathPoints = [];
            return;
        }
        
        const currentConnection = connections.find(c => c.id === repairDragSource.connectionId);
        if (!currentConnection) {
            isRepairingConnection = false;
            repairDragSource = null;
            connectionPathPoints = [];
            return;
        }
        
        const endX = ev.clientX - mapRect.left;
        const endY = ev.clientY - mapRect.top;
        const targetEndpoint = resolveRepairEndpointFromLoosePoint(currentConnection, endX, endY);
        
        const sourcePointIndex = repairDragSource.endpointType === 'start'
            ? repairDragSource.segmentIndex
            : repairDragSource.segmentIndex + 1;
        const targetPointIndex = targetEndpoint
            ? (targetEndpoint.endpointType === 'start'
                ? targetEndpoint.segmentIndex
                : targetEndpoint.segmentIndex + 1)
            : null;
        
        const hasValidRange = targetPointIndex !== null && sourcePointIndex !== targetPointIndex;
        
        if (hasValidRange && Array.isArray(currentConnection.deletedSegments)) {
            const minPointIndex = Math.min(sourcePointIndex, targetPointIndex);
            const maxPointIndex = Math.max(sourcePointIndex, targetPointIndex);
            // Между двумя точками с индексами [a..b] находятся сегменты [a..b-1]
            const segmentIndexesToRestore = new Set();
            for (let segmentIdx = minPointIndex; segmentIdx < maxPointIndex; segmentIdx++) {
                segmentIndexesToRestore.add(segmentIdx);
            }
            
            const beforeCount = currentConnection.deletedSegments.length;
            currentConnection.deletedSegments = currentConnection.deletedSegments
                .filter(idx => !segmentIndexesToRestore.has(idx));
            
            const restoredAny = currentConnection.deletedSegments.length < beforeCount;
            if (restoredAny) {
                saveMapState();
                updateConnections();
            }
        } else if (targetEndpoint && Array.isArray(currentConnection.deletedSegments)) {
            // Фолбэк для клика по противоположному концу того же сегмента
            const canRepairSingle = targetEndpoint.segmentIndex === repairDragSource.segmentIndex &&
                targetEndpoint.endpointType !== repairDragSource.endpointType;
            if (canRepairSingle) {
                currentConnection.deletedSegments = currentConnection.deletedSegments
                    .filter(idx => idx !== repairDragSource.segmentIndex);
                saveMapState();
                updateConnections();
            }
        }
        
        isRepairingConnection = false;
        repairDragSource = null;
        connectionPathPoints = [];
    };
    
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
}

function askConveyorDeleteAction(canDeleteSegment) {
    const segmentOption = canDeleteSegment ? '1 - удалить только сегмент\n' : '';
    const value = prompt(
        `Удаление конвейера:\n${segmentOption}2 - удалить весь конвейер\n0 - отмена`,
        canDeleteSegment ? '1' : '2'
    );
    
    if (value === null) return null;
    const normalized = String(value).trim();
    
    if (normalized === '0' || normalized === '') return null;
    if (normalized === '2') return 'all';
    if (normalized === '1' && canDeleteSegment) return 'segment';
    return null;
}

function isConnectionManagedBySplitter(connection) {
    if (connection && connection.splitterId) return true;
    if (!connection || !Array.isArray(connection.pathElements) || connection.pathElements.length === 0) {
        return false;
    }
    const lastElementId = connection.pathElements[connection.pathElements.length - 1];
    const lastElement = window.conveyorElements?.find(e => e.id === lastElementId);
    return !!lastElement && lastElement.elementType === 'splitter';
}

function sanitizeConveyorElements() {
    if (!Array.isArray(window.conveyorElements)) {
        window.conveyorElements = [];
        return;
    }
    
    if (!Array.isArray(connections) || connections.length === 0) {
        window.conveyorElements = [];
        return;
    }
    
    window.conveyorElements = window.conveyorElements
        .map((element) => {
            const elementType = resolveConveyorElementType(element?.elementType, element?.facility);
            if (!elementType) return null;
            if (!Number.isFinite(element?.x) || !Number.isFinite(element?.y)) return null;
            
            const hasRelatedConnection = connections.some((conn) =>
                conn.id === element.connectionId ||
                (Array.isArray(conn.pathElements) && conn.pathElements.includes(element.id)) ||
                conn.splitterId === element.id
            );
            if (!hasRelatedConnection) return null;
            
            return {
                ...element,
                elementType,
                icon: element.icon || (elementType === 'bridge' ? '🌉' : '🔀')
            };
        })
        .filter(Boolean);
}

// Инициализация
document.addEventListener('DOMContentLoaded', function() {
    try {
        console.log('Инициализация карты производства...');
        
        // Небольшая задержка для гарантии, что все элементы загружены
        setTimeout(function() {
            initializeMap();
            initializeToolbar();
            createResourcePoints();
            loadMapState();
            initializeBlueprints();
            // По умолчанию включаем детальный режим с сеткой
            setMapViewMode(mapViewMode || 'grid');
            console.log('Инициализация завершена успешно');
        }, 100);
        
        // Закрытие контекстного меню при клике вне его
        document.addEventListener('click', function(e) {
            if (contextMenu && !contextMenu.contains(e.target)) {
                closeContextMenu();
            }
        });
        
        // При изменении размера окна пересчитываем пиксельные пути и элементы конвеера
        window.addEventListener('resize', handleMapResize);
    } catch (error) {
        console.error('Критическая ошибка при инициализации:', error);
        alert('Ошибка инициализации карты: ' + error.message);
    }
});

// Инициализация карты
function initializeMap() {
    const mapContainer = document.getElementById('map-container');
    
    if (!mapContainer) {
        console.error('Элемент map-container не найден!');
        // Попробуем еще раз через небольшую задержку
        setTimeout(initializeMap, 200);
        return;
    }
    
    console.log('Инициализация карты, map-container найден');
    
    // Обработка dragenter - важно для правильной работы drag & drop
    mapContainer.addEventListener('dragenter', function(e) {
        e.preventDefault();
        e.stopPropagation();
        console.log('Dragenter на карте');
        mapContainer.style.backgroundColor = '#c8e6ff';
    }, false);
    
    mapContainer.addEventListener('dragleave', function(e) {
        e.preventDefault();
        e.stopPropagation();
        console.log('Dragleave с карты');
        mapContainer.style.backgroundColor = '';
    }, false);
    
    // Обработка dragover - обязательно preventDefault для работы drop
    mapContainer.addEventListener('dragover', function(e) {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
    }, false);
    
    // Обработка drop
    mapContainer.addEventListener('drop', function(e) {
        e.preventDefault();
        e.stopPropagation();
        mapContainer.style.backgroundColor = '';
        console.log('Drop event triggered на карте');
        try {
            const dataString = e.dataTransfer.getData('application/json');
            console.log('Полученные данные:', dataString);
            if (!dataString || dataString === 'null' || dataString === 'undefined' || dataString.trim() === '') {
                console.error('Нет данных для передачи');
                alert('Ошибка: данные не были переданы. Убедитесь, что вы перетаскиваете структуру из панели инструментов.');
                return;
            }
            const facilityData = JSON.parse(dataString);
            console.log('Распарсенные данные структуры:', facilityData);
            
            if (!facilityData || !facilityData.type) {
                console.error('Некорректные данные структуры:', facilityData);
                alert('Ошибка: некорректные данные структуры');
                return;
            }
            
            const rect = mapContainer.getBoundingClientRect();
            const rawX = ((e.clientX - rect.left) / rect.width) * 100;
            const rawY = ((e.clientY - rect.top) / rect.height) * 100;
            let x = Math.max(0, Math.min(100, rawX));
            let y = Math.max(0, Math.min(100, rawY));
            
            // В детальном режиме размещаем структуры по клеткам сетки
            if (mapViewMode === 'grid') {
                const snapped = snapPercentToGrid(x, y);
                x = snapped.x;
                y = snapped.y;
            }
            
            // Если это элемент конвеера, обрабатываем отдельно
            if (facilityData.type === 'conveyor_element') {
                const pixelX = (e.clientX - rect.left);
                const pixelY = (e.clientY - rect.top);
                placeConveyorElement(facilityData, pixelX, pixelY);
            } else {
                console.log(`Создание структуры "${facilityData.name}" в позиции (${x.toFixed(2)}%, ${y.toFixed(2)}%) [режим карты: ${mapViewMode}]`);
                createFacility(facilityData, x, y);
                console.log('Структура успешно создана');
            }
        } catch (error) {
            console.error('Ошибка при создании структуры:', error);
            console.error('Stack trace:', error.stack);
            alert('Ошибка при создании структуры: ' + error.message + '\n\nПроверьте консоль для подробностей.');
        }
    }, false);
    
    console.log('Обработчики событий для карты установлены');
}

// Инициализация панели инструментов
function initializeToolbar() {
    console.log('Инициализация панели инструментов...');
    
    // Удаляем старые обработчики если они есть
    const toolbarItems = document.querySelectorAll('.toolbar-item');
    console.log(`Найдено ${toolbarItems.length} элементов панели инструментов`);
    
    if (toolbarItems.length === 0) {
        console.warn('Элементы панели инструментов не найдены!');
        // Попробуем еще раз через небольшую задержку
        setTimeout(initializeToolbar, 200);
        return;
    }
    
    // Добавляем обработчики напрямую для каждого элемента
    toolbarItems.forEach((item, index) => {
        // Убеждаемся, что элемент draggable
        if (!item.hasAttribute('draggable')) {
            item.setAttribute('draggable', 'true');
        }
        
        // Удаляем старые обработчики
        const newItem = item.cloneNode(true);
        item.parentNode.replaceChild(newItem, item);
        
        // Добавляем новый обработчик
        newItem.addEventListener('dragstart', function(e) {
            try {
                console.log(`Dragstart на элементе ${index + 1}:`, this.dataset.name || this.textContent);
                const data = {
                    type: this.dataset.type || '',
                    facility: this.dataset.facility || '',
                    elementType: this.dataset.elementType || '',
                    name: this.dataset.name || '',
                    icon: this.dataset.icon || '🏭',
                    product: this.dataset.product || '',
                    inputs: this.dataset.inputs ? this.dataset.inputs.split(',') : [],
                    rate: parseFloat(this.dataset.rate) || 0,
                    capacity: parseFloat(this.dataset.capacity) || 0,
                    powerOutput: parseFloat(this.dataset.powerOutput) || 0,
                    powerCapacity: parseFloat(this.dataset.powerCapacity) || 0,
                    miningTime: parseFloat(this.dataset.miningTime) || 0,
                    productionTime: parseFloat(this.dataset.productionTime) || 0
                };
                console.log('Данные для перетаскивания:', data);
                
                if (!data.type) {
                    console.error('Тип структуры не определен!', this);
                    alert('Ошибка: тип структуры не определен');
                    e.preventDefault();
                    return;
                }
                
                e.dataTransfer.setData('application/json', JSON.stringify(data));
                e.dataTransfer.effectAllowed = 'copy';
                console.log('Данные установлены в dataTransfer');
            } catch (error) {
                console.error('Ошибка при подготовке данных для перетаскивания:', error);
                alert('Ошибка при перетаскивании: ' + error.message);
                e.preventDefault();
            }
        });
        
        // Также добавляем визуальную обратную связь
        newItem.addEventListener('drag', function(e) {
            this.style.opacity = '0.5';
        });
        
        newItem.addEventListener('dragend', function(e) {
            this.style.opacity = '1';
        });
    });
    
    console.log(`Инициализировано ${toolbarItems.length} элементов панели инструментов`);
}

// Создание структуры на карте
function createFacility(data, x, y) {
    if (!data || !data.type) {
        console.error('Некорректные данные для создания структуры:', data);
        alert('Ошибка: некорректные данные структуры');
        return;
    }
    
    // Проверяем, можно ли разместить структуру в этой точке
    if (!canPlaceFacilityAt(data, x, y)) {
        alert('Эта структура может быть размещена только на соответствующей ресурсной точке!');
        return;
    }
    
    facilityCounter++;
    const facilityId = `facility_${facilityCounter}`;
    
    // Определяем емкость по умолчанию в зависимости от типа
    let defaultCapacity = data.capacity || 0;
    if (!defaultCapacity) {
        if (data.type === 'mining') {
            defaultCapacity = 5000; // Емкость для шахт
        } else if (data.type === 'production' || data.type === 'chemical' || data.type === 'bio') {
            defaultCapacity = 3000; // Емкость для заводов
        } else if (data.type === 'hub') {
            defaultCapacity = 100000; // Емкость для заводского центра
        }
    }
    
    // Определяем потребление энергии
    let powerConsumption = 0;
    let powerOutput = data.powerOutput || 0;
    let powerCapacity = data.powerCapacity || 0;
    
    // Электростанции, подстанции, заводской центр и конвеерные элементы НЕ потребляют энергию
    if (data.type === 'power' || data.facility === 'coal_power_plant' || 
        data.facility === 'nuclear_power_plant' || data.facility === 'solar_power_plant' ||
        data.type === 'substation' || data.facility === 'substation' ||
        data.type === 'hub' || data.facility === 'factory_hub' ||
        data.type === 'conveyor') {
        powerConsumption = 0;
    } else {
        // Обычные структуры потребляют энергию
        if (data.type === 'mining') {
            powerConsumption = 50; // кВт для шахт
        } else if (data.type === 'production' || data.type === 'chemical' || data.type === 'bio') {
            powerConsumption = 100; // кВт для заводов
        }
    }
    
    // Вычисляем время добычи/производства на основе скорости (индивидуально для каждой структуры)
    let miningTime = 0;
    let productionTime = 0;
    if (data.type === 'mining') {
        // Время добычи зависит от скорости: базовое время * коэффициент скорости
        // Чем выше скорость, тем больше время на единицу (более реалистично)
        const baseMiningTime = 8; // базовое время в секундах для 100 ед/ч
        const normalizedRate = Math.max(50, data.rate) / 100; // нормализуем скорость (100 ед/ч = 1)
        // Чем выше скорость добычи, тем больше время на цикл (нормализуем)
        miningTime = baseMiningTime * (1 + normalizedRate * 0.5); // от 8 до 12 секунд
        miningTime = Math.max(6, Math.min(15, miningTime)); // ограничиваем от 6 до 15 секунд
    } else if (data.type === 'production' || data.type === 'chemical' || data.type === 'bio') {
        // Время производства зависит от скорости производства
        const baseProductionTime = 12; // базовое время в секундах для 50 ед/ч
        const normalizedRate = Math.max(30, data.rate) / 50; // нормализуем скорость (50 ед/ч = 1)
        productionTime = baseProductionTime * (1 + normalizedRate * 0.3); // от 12 до 18 секунд
        productionTime = Math.max(8, Math.min(25, productionTime)); // ограничиваем от 8 до 25 секунд
    }
    
    const facility = {
        id: facilityId,
        type: data.type,
        facility: data.facility,
        name: data.name,
        icon: data.icon,
        product: data.product,
        inputs: data.inputs,
        rate: data.rate,
        capacity: defaultCapacity,
        x: x,
        y: y,
        storage: {}, // Входной склад для производственных структур
        outputStorage: {}, // Выходной склад для готовой продукции
        productionRate: data.rate,
        isRunning: false,
        isBlocked: false,
        powerConsumption: powerConsumption,
        powerOutput: powerOutput,
        powerCapacity: powerCapacity,
        currentPower: 0,
        hasPower: false,
        miningProgress: 0, // Прогресс добычи для шахт (0-1)
        productionProgress: 0, // Прогресс производства для заводов (0-1)
        miningTime: miningTime, // Время добычи в секундах (индивидуальное для каждой шахты)
        productionTime: productionTime, // Время производства в секундах (индивидуальное для каждого завода)
        outputPortResources: {}, // Настройка ресурсов для точек выхода конвееров
        isBridge: data.facility === 'conveyor_bridge', // Флаг для мостов
        isSplitter: data.facility === 'conveyor_splitter' // Флаг для разделителей
    };
    
    facilities.push(facility);
    renderFacility(facility);
    
    // Автоматически создаем связи для новых структур
    if (facility.type === 'mining' && facility.product) {
        // Шахты автоматически связываются с заводским центром
        autoConnectToHub(facility);
    } else if (facility.type === 'storage') {
        // Хранилища автоматически связываются с заводским центром
        autoConnectStorageToHub(facility);
    }
    
    saveMapState();
    updateMonitoring();
}

// Автоматическое подключение шахты к заводскому центру
// Шахты передают ресурсы автоматически БЕЗ создания видимых связей
function autoConnectToHub(miningFacility) {
    // Шахты теперь передают ресурсы напрямую в simulateStep без создания связей
    // Эта функция больше не создает связи, только помечает шахту для автоматической передачи
}

// Автоматическое подключение хранилища к заводскому центру
function autoConnectStorageToHub(storageFacility) {
    const hub = facilities.find(f => f.type === 'hub' || f.facility === 'factory_hub');
    if (!hub) return;
    
    // Создаем связи для всех ресурсов в хранилище
    Object.keys(storageFacility.storage || {}).forEach(resource => {
        const existingConnection = connections.find(c => 
            c.from === storageFacility.id && c.to === hub.id && c.resource === resource
        );
        
        if (!existingConnection) {
            connections.push({
                id: `conn_${Date.now()}_${Math.random()}`,
                from: storageFacility.id,
                to: hub.id,
                resource: resource,
                rate: 100, // 100 единиц в час
                currentRate: 0,
                isBlocked: false,
                lastTransferTime: 0
            });
        }
    });
    
    updateConnections();
}

// Отрисовка структуры
function renderFacility(facility) {
    const mapContainer = document.getElementById('map-container');
    
    if (!mapContainer) {
        console.error('Элемент map-container не найден при отрисовке структуры!');
        return;
    }
    
    // Удаляем старый элемент если есть
    const oldElement = document.getElementById(facility.id);
    if (oldElement) {
        oldElement.remove();
    }
    
    const facilityElement = document.createElement('div');
    facilityElement.id = facility.id;
    
    // Определяем класс в зависимости от типа
    let facilityClass = facility.type;
    if (facility.type === 'power' && facility.facility !== 'substation') {
        facilityClass = 'power';
    } else if (facility.type === 'substation' || facility.facility === 'substation') {
        facilityClass = 'substation';
    } else if (facility.type === 'hub' || facility.facility === 'factory_hub') {
        facilityClass = 'hub';
    } else if (facility.type === 'conveyor') {
        facilityClass = 'conveyor';
        if (facility.isBridge) {
            facilityClass += ' is-bridge';
        } else if (facility.isSplitter) {
            facilityClass += ' is-splitter';
        }
    }
    
    facilityElement.className = `facility ${facilityClass}`;
    facilityElement.style.left = `${facility.x}%`;
    facilityElement.style.top = `${facility.y}%`;
    facilityElement.setAttribute('data-facility-id', facility.id);
    
    // Иконка
    const icon = document.createElement('div');
    icon.textContent = facility.icon;
    icon.style.fontSize = '1.8em';
    facilityElement.appendChild(icon);
    
    // Название
    const label = document.createElement('div');
    label.className = 'facility-label';
    label.textContent = facility.name;
    facilityElement.appendChild(label);
    
    // Для всех структур - показываем заполненность
    const capacityBar = document.createElement('div');
    capacityBar.className = 'facility-capacity';
    capacityBar.id = `${facility.id}_capacity`;
    facilityElement.appendChild(capacityBar);
    
    // Кнопка удаления убрана - удаление теперь в режиме удаления
    
    // Визуальные точки входа/выхода для заводов, заводского центра, складов и конвеерных элементов:
    if (
        facility.type === 'hub' ||
        facility.type === 'production' ||
        facility.type === 'chemical' ||
        facility.type === 'bio' ||
        facility.type === 'storage' ||
        facility.type === 'conveyor'
    ) {
        // Определяем количество портов: для hub - 5, для разделителей - 1 вход и 3 выхода, для мостов - 1 вход и 1 выход, для остальных - 3
        let inputPortCount, outputPortCount;
        if (facility.type === 'hub') {
            inputPortCount = 5;
            outputPortCount = 5;
        } else if (facility.isSplitter) {
            inputPortCount = 1;
            outputPortCount = 3; // Разделитель имеет 3 выхода: 1 слева, 1 справа, 1 снизу
        } else if (facility.isBridge) {
            inputPortCount = 1;
            outputPortCount = 1; // Мост имеет 1 вход и 1 выход
        } else {
            inputPortCount = 3;
            outputPortCount = 3;
        }
        
        // Входы
        for (let i = 0; i < inputPortCount; i++) {
            const port = document.createElement('div');
            // Для hub: первые 3 порта слева, последние 2 сверху
            if (facility.type === 'hub' && i >= 3) {
                port.className = `facility-port input-port input-port-${i} input-port-top`;
            } else {
                port.className = `facility-port input-port input-port-${i}`;
            }
            port.setAttribute('data-port-type', 'input');
            port.setAttribute('data-port-index', String(i));
            // В режиме связей позволяем начинать/заканчивать конвеер с порта
            port.addEventListener('mousedown', (e) => {
                if (connectionMode) {
                    e.stopPropagation();
                    startConnectionDraw(e, facility, 'input', i);
                }
            });
            facilityElement.appendChild(port);
        }
        // Выходы
        for (let i = 0; i < outputPortCount; i++) {
            const port = document.createElement('div');
            // Для hub: первые 3 порта справа, последние 2 сверху
            if (facility.type === 'hub' && i >= 3) {
                port.className = `facility-port output-port output-port-${i} output-port-top`;
            } else if (facility.isSplitter) {
                // Для разделителя: порт 0 - слева, порт 1 - справа, порт 2 - снизу
                if (i === 0) {
                    port.className = `facility-port output-port output-port-${i} output-port-left`;
                } else if (i === 1) {
                    port.className = `facility-port output-port output-port-${i} output-port-right`;
                } else {
                    port.className = `facility-port output-port output-port-${i} output-port-bottom`;
                }
            } else {
                port.className = `facility-port output-port output-port-${i}`;
            }
            port.setAttribute('data-port-type', 'output');
            port.setAttribute('data-port-index', String(i));
            // Старт рисования конвеера с точки выхода
            port.addEventListener('mousedown', (e) => {
                if (connectionMode && e.button === 0) {
                    e.stopPropagation();
                    startConnectionDraw(e, facility, 'output', i);
                }
            });
            // Правый клик по точке выхода — выбор ресурса для этого порта
            port.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                e.stopPropagation();
                let availableResources = [];
                if (facility.type === 'hub' || facility.type === 'storage') {
                    availableResources = Object.keys(facility.storage || {});
                } else {
                    if (facility.outputStorage && Object.keys(facility.outputStorage).length > 0) {
                        availableResources = Object.keys(facility.outputStorage);
                    } else if (facility.product) {
                        availableResources = [facility.product];
                    }
                }
                if (availableResources.length === 0) {
                    alert('Для этой точки выхода пока нет доступных ресурсов.');
                    return;
                }
                showOutputPortResourceSelection(facility, i, availableResources);
            });
            facilityElement.appendChild(port);
        }
    }
    
    // Обработчики событий
    facilityElement.addEventListener('mousedown', function(e) {
        if (e.button === 0) { // Левая кнопка мыши
            if (deleteMode) {
                e.stopPropagation();
                if (confirm(`Удалить структуру "${facility.name}"?`)) {
                    deleteFacility(facility.id);
                }
            } else if (powerMode) {
                e.stopPropagation();
                startPowerConnectionDraw(e, facility);
            } else if (connectionMode) {
                handleFacilityClick(this);
            } else if (moveMode) {
                // Шахты нельзя перемещать — они должны оставаться на своей ресурсной точке
                if (facility.type === 'mining') {
                    return;
                }
                startDrag(e, facility);
            }
            // Если не в режиме перемещения, структуры нельзя перемещать
        }
    });
    
    facilityElement.addEventListener('contextmenu', function(e) {
        e.preventDefault();
        
        const now = Date.now();
        // Если два правых клика по одной и той же структуре подряд — показываем главный интерфейс
        if (lastRightClickFacilityId === facility.id && now - lastRightClickTime < 400) {
            lastRightClickTime = 0;
            lastRightClickFacilityId = null;
            e.stopPropagation();
            showFacilityDetailsModal(facility);
            return;
        }
        
        lastRightClickTime = now;
        lastRightClickFacilityId = facility.id;
        
        // Обычный одиночный правый клик — контекстное меню
        showContextMenu(e, facility, this);
    });
    
    facilityElement.addEventListener('click', function(e) {
        if (!connectionMode && !powerMode && e.button === 0) {
            // Левый клик - показать детальное окно
            e.stopPropagation();
            showFacilityDetailsModal(facility);
        }
    });
    
    mapContainer.appendChild(facilityElement);
    updateFacilityDisplay(facility);
}

// Показать контекстное меню
function showContextMenu(e, facility, element) {
    closeContextMenu();
    
    const menu = document.createElement('div');
    menu.className = 'context-menu';
    menu.id = 'context-menu';
    
    const rect = element.getBoundingClientRect();
    const mapRect = document.getElementById('map-container').getBoundingClientRect();
    
    menu.style.left = `${e.clientX - mapRect.left}px`;
    menu.style.top = `${e.clientY - mapRect.top}px`;
    
    let menuContent = `<h4>${facility.icon} ${facility.name}</h4>`;
    
    if (facility.type === 'storage' || facility.type === 'hub') {
        // Интерфейс склада или заводского центра
        const facilityTypeName = facility.type === 'hub' ? 'Заводской центр' : 'Склад';
        menuContent += `<div class="storage-interface">`;
        menuContent += `<div class="storage-header">Ресурсы в ${facilityTypeName.toLowerCase()}:</div>`;
        menuContent += `<div class="storage-items">`;
        
        const storageItems = Object.entries(facility.storage || {});
        if (storageItems.length === 0) {
            menuContent += `<div class="empty-storage">${facilityTypeName} пуст</div>`;
        } else {
            storageItems.forEach(([resource, quantity]) => {
                menuContent += `
                    <div class="storage-item">
                        <span>${getResourceIcon(resource)} ${getResourceName(resource)}: ${Math.floor(quantity || 0)}</span>
                        <button onclick="clearResource('${facility.id}', '${resource}')" class="btn-clear">Очистить</button>
                    </div>
                `;
            });
        }
        
        menuContent += `</div>`;
        const totalStorage = Object.values(facility.storage || {}).reduce((sum, val) => sum + (val || 0), 0);
        menuContent += `<div class="storage-capacity">Заполненность: ${Math.floor(totalStorage)} / ${facility.capacity || 0}</div>`;
        if (facility.type === 'hub') {
            menuContent += `<div class="hub-info" style="margin-top: 10px; padding: 10px; background: rgba(156, 39, 176, 0.1); border-radius: 5px;">`;
            menuContent += `<div style="font-size: 0.9em; color: #666;">Шахты автоматически передают ресурсы на центр. Создавайте связи от центра к заводам вручную.</div>`;
            menuContent += `</div>`;
        }
        menuContent += `</div>`;
    } else if (facility.type === 'mining') {
        // Интерфейс шахты
        menuContent += `<div class="mining-interface">`;
        menuContent += `<div class="mining-info">`;
        if (facility.product) {
            menuContent += `<div>Производит: ${getResourceName(facility.product)}</div>`;
        }
        if (facility.productionRate !== undefined) {
            menuContent += `<div>Скорость: ${facility.productionRate} ед/ч</div>`;
        }
        if (facility.powerConsumption !== undefined && facility.powerConsumption > 0) {
            menuContent += `<div>Потребление энергии: ${facility.powerConsumption} кВт</div>`;
        }
        menuContent += `<div>Статус питания: <span class="status ${facility.hasPower ? 'running' : 'stopped'}">${facility.hasPower ? 'Есть' : 'Нет'}</span></div>`;
        menuContent += `<div>Статус: <span class="status ${facility.isRunning ? 'running' : 'stopped'}">${facility.isRunning ? 'Работает' : 'Остановлена'}</span></div>`;
        menuContent += `</div>`;
        
        menuContent += `<div class="mining-storage">`;
        menuContent += `<div class="storage-header">Накоплено:</div>`;
        const outputItems = Object.entries(facility.outputStorage || {});
        if (outputItems.length === 0) {
            menuContent += `<div class="empty-storage">Нет продукции</div>`;
        } else {
            outputItems.forEach(([resource, quantity]) => {
                menuContent += `
                    <div class="storage-item">
                        <span>${getResourceName(resource)}: ${Math.floor(quantity || 0)}</span>
                        <button onclick="clearResource('${facility.id}', '${resource}', true)" class="btn-clear">Очистить</button>
                    </div>
                `;
            });
        }
        const totalOutput = Object.values(facility.outputStorage || {}).reduce((sum, val) => sum + (val || 0), 0);
        menuContent += `<div class="storage-capacity">Заполненность: ${Math.floor(totalOutput)} / ${facility.capacity || 0}</div>`;
        menuContent += `</div>`;
        menuContent += `</div>`;
    } else if (facility.type === 'power' || facility.facility === 'coal_power_plant' || 
               facility.facility === 'nuclear_power_plant' || facility.facility === 'solar_power_plant' ||
               facility.type === 'substation' || facility.facility === 'substation') {
        // Интерфейс электростанции/подстанции - без надписей о блокировке и требуемой энергии
        menuContent += `<div class="power-interface">`;
        menuContent += `<div class="power-info">`;
        if (facility.powerOutput !== undefined && facility.powerOutput > 0) {
            menuContent += `<div>Выработка: ${facility.powerOutput} кВт</div>`;
            if (facility.currentPower !== undefined) {
                menuContent += `<div>Текущая выработка: ${(facility.currentPower * 3600).toFixed(0)} кВт</div>`;
            }
        } else if (facility.powerCapacity !== undefined && facility.powerCapacity > 0) {
            menuContent += `<div>Емкость: ${facility.powerCapacity} кВт</div>`;
            if (facility.currentPower !== undefined) {
                menuContent += `<div>Текущая мощность: ${(facility.currentPower * 3600).toFixed(0)} кВт</div>`;
            }
        }
        menuContent += `<div>Статус: <span class="status ${facility.isRunning ? 'running' : 'stopped'}">${facility.isRunning ? 'Работает' : 'Остановлена'}</span></div>`;
        menuContent += `</div>`;
        menuContent += `</div>`;
    } else {
        // Интерфейс завода
        menuContent += `<div class="factory-interface">`;
        menuContent += `<div class="factory-info">`;
        if (facility.product) {
            menuContent += `<div>Производит: ${getResourceName(facility.product)}</div>`;
        }
        if (facility.productionRate !== undefined) {
            menuContent += `<div>Скорость: ${facility.productionRate} ед/ч</div>`;
        }
        if (facility.powerConsumption !== undefined && facility.powerConsumption > 0) {
            menuContent += `<div>Потребление энергии: ${facility.powerConsumption} кВт</div>`;
        }
        menuContent += `<div>Статус питания: <span class="status ${facility.hasPower ? 'running' : 'stopped'}">${facility.hasPower ? 'Есть' : 'Нет'}</span></div>`;
        menuContent += `<div>Статус: <span class="status ${facility.isRunning ? 'running' : 'stopped'}">${facility.isRunning ? 'Работает' : facility.isBlocked ? 'Заблокирован' : 'Остановлен'}</span></div>`;
        menuContent += `</div>`;
        
        menuContent += `<div class="factory-inputs">`;
        menuContent += `<div class="storage-header">Входные ресурсы:</div>`;
        const inputItems = Object.entries(facility.storage || {});
        if (inputItems.length === 0) {
            menuContent += `<div class="empty-storage">Нет ресурсов</div>`;
        } else {
            inputItems.forEach(([resource, quantity]) => {
                menuContent += `
                    <div class="storage-item">
                        <span>${getResourceName(resource)}: ${Math.floor(quantity || 0)}</span>
                        <button onclick="clearResource('${facility.id}', '${resource}')" class="btn-clear">Очистить</button>
                    </div>
                `;
            });
        }
        const totalInput = Object.values(facility.storage || {}).reduce((sum, val) => sum + (val || 0), 0);
        menuContent += `<div class="storage-capacity">Заполненность входа: ${Math.floor(totalInput)} / ${facility.capacity || 0}</div>`;
        menuContent += `</div>`;
        
        menuContent += `<div class="factory-outputs">`;
        menuContent += `<div class="storage-header">Готовая продукция:</div>`;
        const outputItems = Object.entries(facility.outputStorage || {});
        if (outputItems.length === 0) {
            menuContent += `<div class="empty-storage">Нет продукции</div>`;
        } else {
            outputItems.forEach(([resource, quantity]) => {
                menuContent += `
                    <div class="storage-item">
                        <span>${getResourceName(resource)}: ${Math.floor(quantity || 0)}</span>
                        <button onclick="clearResource('${facility.id}', '${resource}', true)" class="btn-clear">Очистить</button>
                    </div>
                `;
            });
        }
        const totalOutput = Object.values(facility.outputStorage || {}).reduce((sum, val) => sum + (val || 0), 0);
        menuContent += `<div class="storage-capacity">Заполненность выхода: ${Math.floor(totalOutput)} / ${facility.capacity || 0}</div>`;
        menuContent += `</div>`;
        menuContent += `</div>`;
    }
    
    menu.innerHTML = menuContent;
    document.getElementById('map-container').appendChild(menu);
    contextMenu = menu;
}

// Закрыть контекстное меню
function closeContextMenu() {
    if (contextMenu) {
        contextMenu.remove();
        contextMenu = null;
    }
}

// Очистка ресурса
function clearResource(facilityId, resourceId, isOutput = false) {
    const facility = facilities.find(f => f.id === facilityId);
    if (!facility) return;
    
    if (isOutput) {
        if (facility.outputStorage && facility.outputStorage[resourceId]) {
            facility.outputStorage[resourceId] = 0;
            delete facility.outputStorage[resourceId];
        }
    } else {
        if (facility.storage && facility.storage[resourceId]) {
            facility.storage[resourceId] = 0;
            delete facility.storage[resourceId];
        }
    }
    
    updateFacilityDisplay(facility);
    closeContextMenu();
    saveMapState();
}

// Перетаскивание структуры
function startDrag(e, facility) {
    draggedFacility = facility;
    const facilityElement = document.getElementById(facility.id);
    const rect = facilityElement.getBoundingClientRect();
    
    dragOffset.x = e.clientX - rect.left - rect.width / 2;
    dragOffset.y = e.clientY - rect.top - rect.height / 2;
    
    // Запоминаем начальную позицию (в процентах), чтобы можно было откатить
    const mapContainer = document.getElementById('map-container');
    const mapRect = mapContainer.getBoundingClientRect();
    const startX = ((rect.left + rect.width / 2 - mapRect.left) / mapRect.width) * 100;
    const startY = ((rect.top + rect.height / 2 - mapRect.top) / mapRect.height) * 100;
    dragStartPos = { x: startX, y: startY };
    
    document.addEventListener('mousemove', onDrag);
    document.addEventListener('mouseup', stopDrag);
    
    facilityElement.style.cursor = 'grabbing';
}

function onDrag(e) {
    if (!draggedFacility) return;
    
    const mapContainer = document.getElementById('map-container');
    const mapRect = mapContainer.getBoundingClientRect();
    
    const x = ((e.clientX - mapRect.left - dragOffset.x) / mapRect.width) * 100;
    const y = ((e.clientY - mapRect.top - dragOffset.y) / mapRect.height) * 100;
    
    let clampedX = Math.max(0, Math.min(100, x));
    let clampedY = Math.max(0, Math.min(100, y));
    
    // В детальном режиме привязываем структуру к клеткам сетки
    if (mapViewMode === 'grid') {
        const snapped = snapPercentToGrid(clampedX, clampedY);
        clampedX = snapped.x;
        clampedY = snapped.y;
    }
    
    draggedFacility.x = clampedX;
    draggedFacility.y = clampedY;
    
    const facilityElement = document.getElementById(draggedFacility.id);
    facilityElement.style.left = `${clampedX}%`;
    facilityElement.style.top = `${clampedY}%`;
    
    updateConnections();
}

function stopDrag() {
    if (draggedFacility) {
        const facilityElement = document.getElementById(draggedFacility.id);
        if (facilityElement) {
            // Если это шахта, запрещаем отпускать её вне ресурсной точки
            if (draggedFacility.type === 'mining') {
                const canStayHere = canPlaceFacilityAt(
                    { type: draggedFacility.type, facility: draggedFacility.facility },
                    draggedFacility.x,
                    draggedFacility.y
                );
                
                if (!canStayHere && dragStartPos) {
                    // Откатываем к исходной позиции
                    draggedFacility.x = dragStartPos.x;
                    draggedFacility.y = dragStartPos.y;
                    facilityElement.style.left = `${dragStartPos.x}%`;
                    facilityElement.style.top = `${dragStartPos.y}%`;
                }
            }
            
            facilityElement.style.cursor = 'move';
        }
        
        const movedFacilityId = draggedFacility ? draggedFacility.id : null;
        draggedFacility = null;
        dragStartPos = null;
        saveMapState();
        updateConnections();
        
        // Проверяем состыковку конвееров после перемещения и обновления соединений
        if (movedFacilityId) {
            validateConveyorConnections(movedFacilityId);
        }
    }
    
    document.removeEventListener('mousemove', onDrag);
    document.removeEventListener('mouseup', stopDrag);
}

// Проверка состыковки конвееров после перемещения структуры
function validateConveyorConnections(movedFacilityId) {
    const mapContainer = document.getElementById('map-container');
    if (!mapContainer) return;
    
    const mapRect = mapContainer.getBoundingClientRect();
    
    // Находим все конвееры, связанные с перемещенной структурой
    const relatedConnections = connections.filter(conn => 
        conn.from === movedFacilityId || conn.to === movedFacilityId
    );
    
    relatedConnections.forEach(connection => {
        const fromFacility = facilities.find(f => f.id === connection.from);
        const toFacility = facilities.find(f => f.id === connection.to);
        
        if (!fromFacility || !toFacility) {
            // Структура не найдена - конвеер не работает
            connection.isBlocked = true;
            connection.currentRate = 0;
            return;
        }
        
        const fromElement = document.getElementById(fromFacility.id);
        const toElement = document.getElementById(toFacility.id);
        
        if (!fromElement || !toElement) {
            // Элементы не найдены - конвеер не работает
            connection.isBlocked = true;
            connection.currentRate = 0;
            return;
        }
        
        // Проверяем наличие портов
        const fromPortIndex = typeof connection.fromPortIndex === 'number'
            ? connection.fromPortIndex
            : 0;
        const toPortIndex = typeof connection.toPortIndex === 'number'
            ? connection.toPortIndex
            : 0;
        
        const fromPort = fromElement.querySelector(`.facility-port.output-port[data-port-index="${fromPortIndex}"]`);
        const toPort = toElement.querySelector(`.facility-port.input-port[data-port-index="${toPortIndex}"]`);
        
        if (!fromPort || !toPort) {
            // Порты не найдены - конвеер не работает
            connection.isBlocked = true;
            connection.currentRate = 0;
            return;
        }
        
        // Получаем полный путь конвеера (включая все сегменты через мосты)
        const fullPathPoints = getFullPathForConnection(connection);
        
        // Проверяем, что путь конвеера начинается/заканчивается у портов
        if (fullPathPoints && fullPathPoints.length > 0) {
            const fromPortRect = fromPort.getBoundingClientRect();
            const toPortRect = toPort.getBoundingClientRect();
            
            const fromPortX = fromPortRect.left - mapRect.left + fromPortRect.width / 2;
            const fromPortY = fromPortRect.top - mapRect.top + fromPortRect.height / 2;
            const toPortX = toPortRect.left - mapRect.left + toPortRect.width / 2;
            const toPortY = toPortRect.top - mapRect.top + toPortRect.height / 2;
            
            // Проверяем первую точку пути (должна быть близко к порту выхода)
            const firstPoint = fullPathPoints[0];
            const distanceFromStart = Math.sqrt(
                Math.pow(firstPoint.x - fromPortX, 2) + Math.pow(firstPoint.y - fromPortY, 2)
            );
            
            // Проверяем последнюю точку пути (должна быть близко к порту входа)
            const lastPoint = fullPathPoints[fullPathPoints.length - 1];
            const distanceToEnd = Math.sqrt(
                Math.pow(lastPoint.x - toPortX, 2) + Math.pow(lastPoint.y - toPortY, 2)
            );
            
            // Если расстояние больше 30 пикселей, конвеер не состыкован
            if (distanceFromStart > 30 || distanceToEnd > 30) {
                connection.isBlocked = true;
                connection.currentRate = 0;
            } else {
                // Конвеер состыкован правильно
                connection.isBlocked = false;
            }
        } else {
            // Нет пути - конвеер не работает
            connection.isBlocked = true;
            connection.currentRate = 0;
        }
    });
}

// Удаление структуры
function deleteFacility(facilityId) {
    facilities = facilities.filter(f => f.id !== facilityId);
    connections = connections.filter(c => c.from !== facilityId && c.to !== facilityId);
    
    const facilityElement = document.getElementById(facilityId);
    if (facilityElement) {
        facilityElement.remove();
    }
    
    updateConnections();
    saveMapState();
    updateMonitoring();
}

// Режим создания связей
function toggleConnectionMode() {
    if (powerMode) {
        togglePowerMode(); // Отключаем режим питания если активен
    }
    if (deleteMode) {
        toggleDeleteMode(); // Отключаем режим удаления если активен
    }
    if (moveMode) {
        toggleMoveMode(); // Отключаем режим перемещения если активен
    }
    
    connectionMode = !connectionMode;
    const btn = document.getElementById('connection-mode-btn');
    const mapContainer = document.getElementById('map-container');
    
    if (connectionMode) {
        btn.classList.add('active');
        mapContainer.classList.add('connection-mode');
        btn.textContent = '❌ Отменить режим связей';
    } else {
        btn.classList.remove('active');
        mapContainer.classList.remove('connection-mode');
        btn.textContent = '🔗 Режим связей';
        connectionSource = null;
        selectedFacility = null;
        // Сбрасываем рисование временного конвеера
        isDrawingConnection = false;
        connectionDragSource = null;
        const resourceSvg = document.getElementById('resource-connections');
        if (resourceSvg && tempConnectionPath) {
            tempConnectionPath.remove();
            tempConnectionPath = null;
        }
    }
    
    // Обновляем отображение элементов конвеера для обновления обработчиков портов
    renderConveyorElements();
}

// Режим создания энергетических связей
function togglePowerMode() {
    if (connectionMode) {
        toggleConnectionMode(); // Отключаем режим связей если активен
    }
    if (deleteMode) {
        toggleDeleteMode(); // Отключаем режим удаления если активен
    }
    if (moveMode) {
        toggleMoveMode(); // Отключаем режим перемещения если активен
    }
    
    powerMode = !powerMode;
    const btn = document.getElementById('power-mode-btn');
    const mapContainer = document.getElementById('map-container');
    
    if (powerMode) {
        btn.classList.add('active');
        mapContainer.classList.add('power-mode');
        btn.textContent = '❌ Отменить режим питания';
    } else {
        btn.classList.remove('active');
        mapContainer.classList.remove('power-mode');
        btn.textContent = '⚡ Режим электропитания';
        powerSource = null;
        selectedFacility = null;
        
        // Очищаем временные пути при выходе из режима
        if (tempPowerConnectionPath) {
            tempPowerConnectionPath.remove();
            tempPowerConnectionPath = null;
        }
        isDrawingPowerConnection = false;
        powerConnectionSource = null;
        powerConnectionPathPoints = [];
    }
}

// Режим удаления
function toggleDeleteMode() {
    if (connectionMode) {
        toggleConnectionMode(); // Отключаем режим связей если активен
    }
    if (powerMode) {
        togglePowerMode(); // Отключаем режим питания если активен
    }
    if (moveMode) {
        toggleMoveMode(); // Отключаем режим перемещения если активен
    }
    
    deleteMode = !deleteMode;
    const btn = document.getElementById('delete-mode-btn');
    const mapContainer = document.getElementById('map-container');
    
    if (deleteMode) {
        btn.classList.add('active');
        mapContainer.classList.add('delete-mode');
        btn.textContent = '❌ Отменить режим удаления';
        mapContainer.style.cursor = 'crosshair';
    } else {
        btn.classList.remove('active');
        mapContainer.classList.remove('delete-mode');
        btn.textContent = '🗑️ Режим удаления';
        mapContainer.style.cursor = '';
    }
    
    // Обновляем отображение элементов конвеера для изменения их кликабельности
    renderConveyorElements();
}

// Режим перемещения структур
function toggleMoveMode() {
    if (connectionMode) {
        toggleConnectionMode(); // Отключаем режим связей если активен
    }
    if (powerMode) {
        togglePowerMode(); // Отключаем режим питания если активен
    }
    if (deleteMode) {
        toggleDeleteMode(); // Отключаем режим удаления если активен
    }
    
    moveMode = !moveMode;
    const btn = document.getElementById('move-mode-btn');
    const mapContainer = document.getElementById('map-container');
    
    if (moveMode) {
        btn.classList.add('active');
        mapContainer.classList.add('move-mode');
        btn.textContent = '❌ Отменить режим перемещения';
        mapContainer.style.cursor = 'move';
    } else {
        btn.classList.remove('active');
        mapContainer.classList.remove('move-mode');
        btn.textContent = '↔️ Режим перемещения';
        mapContainer.style.cursor = '';
    }
}

// Обработка клика по структуре в режиме связей
function handleFacilityClick(element) {
    // Старый режим по клику по кругу оставляем как резервный (поддержка старых карт),
    // но основной способ — рисовать конвеер от порта к порту.
    const facilityId = element.getAttribute('data-facility-id');
    const facility = facilities.find(f => f.id === facilityId);
    
    if (!facility) return;
    
    // Запрещаем создание связей от шахт
    if (facility.type === 'mining') {
        alert('Шахты автоматически передают ресурсы на заводской центр. Нельзя создавать связи от шахт вручную.');
        return;
    }
    
    if (!connectionSource) {
        // Запрещаем выбор шахты как источника
        if (facility.type === 'mining') {
            alert('Шахты автоматически передают ресурсы на заводской центр. Нельзя создавать связи от шахт вручную.');
            return;
        }
        connectionSource = facility;
        element.classList.add('selected');
        selectedFacility = element;
    } else if (connectionSource.id !== facility.id) {
        createConnectionDirectly(connectionSource, facility);
        selectedFacility.classList.remove('selected');
        connectionSource = null;
        selectedFacility = null;
    } else {
        element.classList.remove('selected');
        connectionSource = null;
        selectedFacility = null;
    }
}

// Обработка клика по структуре в режиме электропитания
// Старая функция handlePowerClick оставлена для совместимости, но теперь используется startPowerConnectionDraw
function handlePowerClick(element) {
    // Эта функция больше не используется, заменена на startPowerConnectionDraw
}

// Создание энергетической связи
function createPowerConnection(fromFacility, toFacility) {
    createPowerConnectionWithPath(fromFacility, toFacility, null);
}

// Создание энергетической связи с сохраненным путем
function createPowerConnectionWithPath(fromFacility, toFacility, pathPoints) {
    // Проверяем, не существует ли уже такая связь
    const existing = powerConnections.find(pc => pc.from === fromFacility.id && pc.to === toFacility.id);
    if (existing) {
        alert('Энергетическая связь уже существует');
        return;
    }
    
    // Определяем мощность связи (зависит от потребления приемника)
    const capacity = toFacility.powerConsumption || 100;
    
    const newPowerConnection = {
        id: `power_conn_${Date.now()}_${Math.random()}`,
        from: fromFacility.id,
        to: toFacility.id,
        capacity: capacity,
        currentPower: 0
    };
    
    // Сохраняем путь, если он был передан
    if (pathPoints && pathPoints.length > 0) {
        newPowerConnection.pathPoints = pathPoints;
    }
    
    powerConnections.push(newPowerConnection);
    
    updateConnections();
    saveMapState();
}

// Удаление энергетической связи
function deletePowerConnection(connectionId) {
    powerConnections = powerConnections.filter(pc => pc.id !== connectionId);
    document.querySelectorAll(`[data-power-connection-id="${connectionId}"]`).forEach(el => el.remove());
    saveMapState();
    updateConnections();
}

// Создание связи напрямую с фиксированной скоростью
function createConnectionDirectly(fromFacility, toFacility) {
    // Запрещаем создание связей от шахт
    if (fromFacility.type === 'mining') {
        alert('Шахты автоматически передают ресурсы на заводской центр. Нельзя создавать связи от шахт вручную.');
        return;
    }
    
    let availableResources = [];
    const fixedRate = 100; // Фиксированная скорость передачи (ед/ч)
    
    if (fromFacility.type === 'storage' || fromFacility.type === 'hub') {
        // Для складов и центра - показываем все ресурсы, пользователь выбирает
        availableResources = Object.keys(fromFacility.storage || {}).filter(r => (fromFacility.storage[r] || 0) > 0);
    } else {
        // Проверяем выходной склад производственной структуры
        if (fromFacility.outputStorage && Object.keys(fromFacility.outputStorage).length > 0) {
            availableResources = Object.keys(fromFacility.outputStorage).filter(r => fromFacility.outputStorage[r] > 0);
        } else if (fromFacility.product) {
            availableResources = [fromFacility.product];
        }
    }
    
    if (availableResources.length === 0) {
        alert('Нет доступных ресурсов для передачи');
        return;
    }
    
    // Если несколько ресурсов доступно, показываем модальное окно для выбора
    if (availableResources.length > 1) {
        showResourceSelectionModal(fromFacility, toFacility, availableResources);
    } else {
        // Только один ресурс - создаем связь сразу
        const resource = availableResources[0];
        createConnectionWithResource(fromFacility, toFacility, resource, fixedRate);
    }
}

// Создание связи с указанным ресурсом
function createConnectionWithResource(fromFacility, toFacility, resource, rate) {
    const mapContainer = document.getElementById('map-container');
    if (mapContainer) {
        removeNonVisualConnections(mapContainer);
    }
    
    // Получаем индексы портов из connectionDragSource
    let fromPortIndex = null;
    let toPortIndex = null;
    
    if (connectionDragSource && connectionDragSource.facilityId === fromFacility.id) {
        fromPortIndex = connectionDragSource.portIndex;
    }
    
    if (typeof toFacility.__lastInputPortIndex === 'number') {
        toPortIndex = toFacility.__lastInputPortIndex;
    }
    
    // Проверяем, существует ли уже соединение между этими конкретными портами
    if (fromPortIndex !== null && toPortIndex !== null) {
        const existingConnection = connections.find(c => 
            c.from === fromFacility.id && 
            c.to === toFacility.id &&
            c.fromPortIndex === fromPortIndex &&
            c.toPortIndex === toPortIndex
        );
        
        if (existingConnection) {
            // Если существующая связь уже разорвана удалением сегментов,
            // даем пользователю проложить новый участок заново
            if (isConnectionPathBroken(existingConnection)) {
                connections = connections.filter(c => c.id !== existingConnection.id);
                document.querySelectorAll(`[data-connection-id="${existingConnection.id}"]`).forEach(el => el.remove());
            } else {
                alert('Между этими точками входа и выхода уже существует конвеер.');
                return;
            }
        }
    }
    
    const newConnection = {
        id: `conn_${Date.now()}_${Math.random()}`,
        from: fromFacility.id,
        to: toFacility.id,
        resource: resource,
        rate: rate || 100,
        currentRate: 0,
        isBlocked: false,
        lastTransferTime: 0,
        deletedSegments: []
    };
    
    // Сохраняем информацию о портах
    if (fromPortIndex !== null) {
        newConnection.fromPortIndex = fromPortIndex;
    }
    if (toPortIndex !== null) {
        newConnection.toPortIndex = toPortIndex;
    }
    
    // Сохраняем массив точек пути, если он был передан
    if (connectionDragSource && connectionDragSource.pathPoints && connectionDragSource.pathPoints.length > 0) {
        newConnection.pathPoints = connectionDragSource.pathPoints;
        
        // Проверяем пересечения с существующими конвеерами и вставляем мосты
        checkAndInsertBridges(newConnection);
    } else if (mapContainer) {
        // Для "обычного" конвеера без карандаша автоматически создаем сегменты
        const autoPathPoints = buildAutoSegmentedPath(newConnection, mapContainer);
        if (autoPathPoints && autoPathPoints.length >= 2) {
            newConnection.pathPoints = autoPathPoints;
        }
    }
    
    connections.push(newConnection);
    updateConnections();
    saveMapState();
}

function createConnectionToSplitterInput(fromFacility, fromPortIndex, splitterElementId, resource, pathPoints, rate = 100) {
    if (!fromFacility || !splitterElementId || !Array.isArray(pathPoints) || pathPoints.length < 2) {
        return false;
    }
    
    const splitterElement = window.conveyorElements?.find(e => e.id === splitterElementId && e.elementType === 'splitter');
    if (!splitterElement) {
        alert('Разделитель не найден. Попробуйте обновить карту.');
        return false;
    }
    
    // У разделителя только один вход — заменяем старую входную связь, если она уже есть.
    const existingInputConnections = connections.filter(c =>
        Array.isArray(c.pathElements) &&
        c.pathElements.length > 0 &&
        c.pathElements[c.pathElements.length - 1] === splitterElementId &&
        !c.splitterId
    );
    
    if (existingInputConnections.length > 0) {
        const existingIds = new Set(existingInputConnections.map(c => c.id));
        connections = connections.filter(c => !existingIds.has(c.id));
        existingIds.forEach((id) => {
            document.querySelectorAll(`[data-connection-id="${id}"]`).forEach(el => el.remove());
        });
    }
    
    const newConnection = {
        id: `conn_${Date.now()}_${Math.random()}`,
        from: fromFacility.id,
        // Разделитель является элементом пути, поэтому to остаётся валидной структурой.
        // Для логики распределения важны from/resource/pathElements.
        to: fromFacility.id,
        resource: resource,
        rate: rate || 100,
        currentRate: 0,
        isBlocked: false,
        lastTransferTime: 0,
        deletedSegments: [],
        fromPortIndex: typeof fromPortIndex === 'number' ? fromPortIndex : 0,
        toPortIndex: 0,
        pathPoints: pathPoints,
        pathElements: [splitterElementId]
    };
    
    connections.push(newConnection);
    updateConnections();
    saveMapState();
    return true;
}

// Функция для проверки пересечения двух отрезков
function lineSegmentsIntersect(p1, p2, p3, p4) {
    const x1 = p1.x, y1 = p1.y;
    const x2 = p2.x, y2 = p2.y;
    const x3 = p3.x, y3 = p3.y;
    const x4 = p4.x, y4 = p4.y;
    
    const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
    if (Math.abs(denom) < 0.001) return null; // Параллельные линии
    
    const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom;
    const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / denom;
    
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
        return {
            x: x1 + t * (x2 - x1),
            y: y1 + t * (y2 - y1)
        };
    }
    return null;
}

// Проверка пересечений конвеера с существующими и вставка мостов
function checkAndInsertBridges(newConnection) {
    if (!newConnection.pathPoints || newConnection.pathPoints.length < 2) return;
    
    const intersections = [];
    
    // Проверяем пересечения с каждым существующим конвеером
    connections.forEach(existingConn => {
        if (existingConn.id === newConnection.id || !existingConn.pathPoints || existingConn.pathPoints.length < 2) return;
        
        // Проверяем каждый сегмент нового конвеера с каждым сегментом существующего
        for (let i = 0; i < newConnection.pathPoints.length - 1; i++) {
            const p1 = newConnection.pathPoints[i];
            const p2 = newConnection.pathPoints[i + 1];
            
            for (let j = 0; j < existingConn.pathPoints.length - 1; j++) {
                const p3 = existingConn.pathPoints[j];
                const p4 = existingConn.pathPoints[j + 1];
                
                const intersection = lineSegmentsIntersect(p1, p2, p3, p4);
                if (intersection) {
                    intersections.push({
                        point: intersection,
                        segmentIndex: i,
                        existingConn: existingConn
                    });
                }
            }
        }
    });
    
    // Если есть пересечения, вставляем мосты
    if (intersections.length > 0) {
        // Сортируем пересечения по позиции на пути
        intersections.sort((a, b) => {
            const distA = getDistanceAlongPath(newConnection.pathPoints, a.segmentIndex, a.point);
            const distB = getDistanceAlongPath(newConnection.pathPoints, b.segmentIndex, b.point);
            return distA - distB;
        });
        
        // Вставляем мосты в обратном порядке, чтобы индексы не сбились
        for (let i = intersections.length - 1; i >= 0; i--) {
            const intersection = intersections[i];
            insertBridgeAtPoint(newConnection, intersection.point, intersection.segmentIndex);
        }
    }
}

// Получить расстояние точки вдоль пути
function getDistanceAlongPath(pathPoints, segmentIndex, point) {
    let distance = 0;
    for (let i = 0; i < segmentIndex; i++) {
        distance += Math.sqrt(
            Math.pow(pathPoints[i + 1].x - pathPoints[i].x, 2) +
            Math.pow(pathPoints[i + 1].y - pathPoints[i].y, 2)
        );
    }
    distance += Math.sqrt(
        Math.pow(point.x - pathPoints[segmentIndex].x, 2) +
        Math.pow(point.y - pathPoints[segmentIndex].y, 2)
    );
    return distance;
}

// Обработка соединения с разделителем
function processSplitterConnection(connection, fromFacility, splitter) {
    if (!splitter.storage) {
        splitter.storage = {};
    }
    
    let availableAmount = 0;
    if (fromFacility.type === 'storage' || fromFacility.type === 'hub') {
        availableAmount = fromFacility.storage[connection.resource] || 0;
    } else if (fromFacility.outputStorage && fromFacility.outputStorage[connection.resource]) {
        availableAmount = fromFacility.outputStorage[connection.resource];
    }
    
    if (availableAmount <= 0) {
        connection.currentRate = 0;
        return;
    }
    
    const baseRate = connection.rate || 100;
    const unitsPerSecond = Math.max(0.25, baseRate / 3600);
    const availableUnits = Math.floor(availableAmount);
    
    const now = Date.now();
    const lastTransferTime = connection.lastTransferTime || 0;
    const transferInterval = (1 / unitsPerSecond) * 1000;
    
    if (availableUnits > 0 && (now - lastTransferTime >= transferInterval)) {
        const unitsToTransfer = 1;
        
        // Списываем у источника
        if (fromFacility.type === 'storage' || fromFacility.type === 'hub') {
            fromFacility.storage[connection.resource] = Math.max(0, Math.floor(fromFacility.storage[connection.resource] || 0) - unitsToTransfer);
        } else if (fromFacility.outputStorage && fromFacility.outputStorage[connection.resource]) {
            fromFacility.outputStorage[connection.resource] = Math.max(0, Math.floor(fromFacility.outputStorage[connection.resource]) - unitsToTransfer);
        }
        
        // Добавляем в разделитель
        splitter.storage[connection.resource] = Math.floor(splitter.storage[connection.resource] || 0) + unitsToTransfer;
        connection.lastTransferTime = now;
        connection.currentRate = Math.floor(unitsPerSecond * 3600);
        
        // Создаем анимацию
        const onAnimationComplete = () => {
            updateFacilityDisplay(splitter);
            saveMapState();
        };
        createResourceTransportAnimation(connection, 1, onAnimationComplete);
    }
}

// Обработка выходов разделителя - распределение ресурсов по выходным портам
function processSplitterOutputs(splitter) {
    if (!splitter.storage) return;
    
    // Находим все выходные соединения от разделителя
    const outputConnections = connections.filter(c => c.from === splitter.id);
    
    if (outputConnections.length === 0) return;
    
    // Распределяем ресурсы равномерно по всем выходным портам
    Object.keys(splitter.storage).forEach(resource => {
        const totalAmount = Math.floor(splitter.storage[resource] || 0);
        if (totalAmount <= 0) return;
        
        // Фильтруем соединения по ресурсу
        const resourceConnections = outputConnections.filter(c => c.resource === resource);
        if (resourceConnections.length === 0) return;
        
        // Распределяем ресурсы равномерно
        const amountPerOutput = Math.floor(totalAmount / resourceConnections.length);
        const remainder = totalAmount % resourceConnections.length;
        
        resourceConnections.forEach((conn, index) => {
            const toFacility = facilities.find(f => f.id === conn.to);
            if (!toFacility) return;
            
            // Количество для этого выхода
            const outputAmount = amountPerOutput + (index < remainder ? 1 : 0);
            if (outputAmount <= 0) return;
            
            // Проверяем возможность приема
            if (!toFacility.storage) {
                toFacility.storage = {};
            }
            const currentTotal = Object.values(toFacility.storage || {}).reduce((sum, val) => sum + (val || 0), 0);
            if (currentTotal + outputAmount > (toFacility.capacity || Infinity)) {
                return; // Получатель переполнен
            }
            
            // Передаем ресурс
            const unitsToTransfer = Math.min(outputAmount, 1); // По одной единице за раз
            splitter.storage[resource] = Math.max(0, Math.floor(splitter.storage[resource] || 0) - unitsToTransfer);
            
            const onAnimationComplete = () => {
                toFacility.storage[resource] = Math.floor(toFacility.storage[resource] || 0) + unitsToTransfer;
                updateFacilityDisplay(toFacility);
                updateFacilityDisplay(splitter);
                saveMapState();
            };
            
            createResourceTransportAnimation(conn, 1, onAnimationComplete);
            conn.currentRate = Math.floor((conn.rate || 100) / resourceConnections.length);
        });
    });
}

// Размещение элемента конвеера на ближайшем конвеере
function placeConveyorElement(data, pixelX, pixelY) {
    const mapContainer = document.getElementById('map-container');
    if (!mapContainer) return;
    
    const elementType = resolveConveyorElementType(data.elementType, data.facility);
    if (!elementType) {
        alert('Не удалось определить тип конвеерного элемента (мост/разделитель). Попробуйте перезагрузить страницу.');
        return;
    }
    
    // Находим ближайший конвеер к точке размещения
    let nearestConnection = null;
    let nearestDistance = Infinity;
    let nearestPoint = null;
    let nearestSegmentIndex = -1;
    let nearestPathPoints = null;
    
    connections.forEach(connection => {
        let candidatePathPoints = null;
        if (Array.isArray(connection.pathPoints) && connection.pathPoints.length >= 2) {
            candidatePathPoints = connection.pathPoints;
        } else {
            const anchors = getConnectionAnchorPoints(connection, mapContainer);
            if (anchors) {
                candidatePathPoints = [anchors.start, anchors.end];
            }
        }
        
        if (!candidatePathPoints || candidatePathPoints.length < 2) return;
        
        // Проверяем каждый сегмент конвеера
        for (let i = 0; i < candidatePathPoints.length - 1; i++) {
            if (Array.isArray(connection.deletedSegments) && connection.deletedSegments.includes(i)) {
                continue;
            }
            const p1 = candidatePathPoints[i];
            const p2 = candidatePathPoints[i + 1];
            
            // Вычисляем расстояние от точки до сегмента
            const distance = pointToLineSegmentDistance(pixelX, pixelY, p1.x, p1.y, p2.x, p2.y);
            
            if (distance < nearestDistance && distance < 90) { // Больше допуск для удобного попадания по линии
                nearestDistance = distance;
                nearestConnection = connection;
                nearestSegmentIndex = i;
                nearestPathPoints = candidatePathPoints;
                
                // Находим ближайшую точку на сегменте
                const t = Math.max(0, Math.min(1, 
                    ((pixelX - p1.x) * (p2.x - p1.x) + (pixelY - p1.y) * (p2.y - p1.y)) /
                    ((p2.x - p1.x) * (p2.x - p1.x) + (p2.y - p1.y) * (p2.y - p1.y))
                ));
                nearestPoint = {
                    x: p1.x + t * (p2.x - p1.x),
                    y: p1.y + t * (p2.y - p1.y)
                };
            }
        }
    });
    
    if (!nearestConnection || !nearestPoint) {
        alert('Не найден конвеер рядом с точкой размещения. Разместите элемент рядом с конвеером.');
        return;
    }
    
    // Для связей без явно сохраненного пути формируем минимальный путь,
    // чтобы в него можно было корректно вставить мост/разделитель
    if ((!Array.isArray(nearestConnection.pathPoints) || nearestConnection.pathPoints.length < 2) &&
        Array.isArray(nearestPathPoints) && nearestPathPoints.length >= 2) {
        nearestConnection.pathPoints = nearestPathPoints.map(p => ({ x: p.x, y: p.y }));
    }
    
    // Создаем элемент конвеера
    const elementId = `${elementType}_${Date.now()}_${Math.random()}`;
    
    // Вычисляем угол поворота по направлению потока
    const segment = nearestConnection.pathPoints[nearestSegmentIndex];
    const nextSegment = nearestConnection.pathPoints[nearestSegmentIndex + 1];
    let angle = 0;
    let inputDirection = null; // Направление входящего конвеера для разделителя
    if (segment && nextSegment) {
        const dx = nextSegment.x - segment.x;
        const dy = nextSegment.y - segment.y;
        angle = Math.atan2(dy, dx) * 180 / Math.PI;
        
        // Для разделителя определяем направление входящего конвеера
        if (elementType === 'splitter') {
            // Вычисляем направление от предыдущей точки к точке размещения
            const prevPoint = nearestConnection.pathPoints[nearestSegmentIndex];
            const inputDx = nearestPoint.x - prevPoint.x;
            const inputDy = nearestPoint.y - prevPoint.y;
            const inputAngle = Math.atan2(inputDy, inputDx) * 180 / Math.PI;
            inputDirection = inputAngle;
        }
    }
    
    const element = {
        id: elementId,
        type: 'conveyor_element',
        elementType: elementType,
        icon: data.icon,
        x: nearestPoint.x,
        y: nearestPoint.y,
        angle: angle,
        inputDirection: inputDirection, // Направление входящего конвеера
        connectionId: nearestConnection.id
    };
    
    // Сохраняем элемент
    if (!window.conveyorElements) {
        window.conveyorElements = [];
    }
    window.conveyorElements.push(element);
    
    // Вставляем элемент в путь конвеера
    insertElementIntoConnection(nearestConnection, element, nearestPoint, nearestSegmentIndex);
    
    // Обновляем отображение
    updateConnections();
    saveMapState();
}

// Вычисление расстояния от точки до отрезка
function pointToLineSegmentDistance(px, py, x1, y1, x2, y2) {
    const A = px - x1;
    const B = py - y1;
    const C = x2 - x1;
    const D = y2 - y1;
    
    const dot = A * C + B * D;
    const lenSq = C * C + D * D;
    let param = -1;
    
    if (lenSq !== 0) {
        param = dot / lenSq;
    }
    
    let xx, yy;
    
    if (param < 0) {
        xx = x1;
        yy = y1;
    } else if (param > 1) {
        xx = x2;
        yy = y2;
    } else {
        xx = x1 + param * C;
        yy = y1 + param * D;
    }
    
    const dx = px - xx;
    const dy = py - yy;
    return Math.sqrt(dx * dx + dy * dy);
}

// Вставка элемента в путь конвеера
function insertElementIntoConnection(connection, element, point, segmentIndex) {
    if (!connection.pathPoints || connection.pathPoints.length < 2) return;
    
    // Сохраняем информацию об элементе в соединении
    if (!connection.pathElements) {
        connection.pathElements = [];
    }
    connection.pathElements.push(element.id);
    
    // Разбиваем путь на две части: до элемента и после элемента
    const pathBefore = connection.pathPoints.slice(0, segmentIndex + 1);
    const pathAfter = connection.pathPoints.slice(segmentIndex + 1);
    
    // Добавляем точку элемента в оба пути
    pathBefore.push(point);
    pathAfter.unshift(point);
    
    // Обновляем путь текущего соединения (до элемента)
    connection.pathPoints = pathBefore;
    
    // Для разделителя не создаем автопродолжение на "главный" выход.
    // Выходы подключаются вручную от соответствующих портов разделителя.
    if (element.elementType !== 'splitter') {
        // Для моста создаем одно продолжение пути
        const toFacility = facilities.find(f => f.id === connection.to);
        if (toFacility) {
            const bridgeConnection = {
                id: `conn_${Date.now()}_${Math.random()}`,
                from: connection.from,
                to: connection.to,
                resource: connection.resource,
                rate: connection.rate,
                currentRate: 0,
                isBlocked: false,
                lastTransferTime: 0,
                pathPoints: pathAfter,
                fromPortIndex: connection.fromPortIndex,
                toPortIndex: connection.toPortIndex,
                pathElements: [element.id]
            };
            connections.push(bridgeConnection);
        }
    }
}

// Обработка разделителя как элемента пути
function processSplitterElement(splitterElement) {
    // Находим все выходные соединения от этого разделителя
    const outputConnections = connections.filter(c => 
        c.splitterId === splitterElement.id
    );
    
    if (outputConnections.length === 0) return;
    
    // Находим исходное соединение (до разделителя)
    const sourceConnection = connections.find(c => 
        c.pathElements &&
        c.pathElements.includes(splitterElement.id) &&
        c.pathElements.indexOf(splitterElement.id) === c.pathElements.length - 1 &&
        // Нужен именно вход в разделитель, а не одна из выходных веток.
        !c.splitterId
    );
    
    if (!sourceConnection) return;
    if (!isConnectionPathIntact(sourceConnection)) return;
    
    const fromFacility = facilities.find(f => f.id === sourceConnection.from);
    if (!fromFacility) return;
    
    let availableAmount = 0;
    if (fromFacility.type === 'storage' || fromFacility.type === 'hub') {
        availableAmount = fromFacility.storage[sourceConnection.resource] || 0;
    } else if (fromFacility.outputStorage && fromFacility.outputStorage[sourceConnection.resource]) {
        availableAmount = fromFacility.outputStorage[sourceConnection.resource];
    }
    
    if (availableAmount <= 0) return;
    
    const baseRate = sourceConnection.rate || 100;
    const unitsPerSecond = Math.max(0.25, baseRate / 3600);
    const availableUnits = Math.floor(availableAmount);
    
    const now = Date.now();
    const lastTransferTime = sourceConnection.lastTransferTime || 0;
    const transferInterval = (1 / unitsPerSecond) * 1000;
    
    if (availableUnits > 0 && (now - lastTransferTime >= transferInterval)) {
        // Распределяем ресурсы равномерно по всем выходным соединениям (максимум 3 выхода)
        const activeOutputs = outputConnections.filter(conn => {
            if (!isConnectionPathIntact(conn)) return false;
            const toFacility = facilities.find(f => f.id === conn.to);
            if (!toFacility) return false;
            
            // Проверяем возможность приема
            if (!toFacility.storage) {
                toFacility.storage = {};
            }
            const currentTotal = Object.values(toFacility.storage || {}).reduce((sum, val) => sum + (val || 0), 0);
            return currentTotal < (toFacility.capacity || Infinity);
        });
        
        if (activeOutputs.length === 0) return;
        
        const unitsToTransfer = 1;
        
        // Списываем у источника
        if (fromFacility.type === 'storage' || fromFacility.type === 'hub') {
            fromFacility.storage[sourceConnection.resource] = Math.max(0, Math.floor(fromFacility.storage[sourceConnection.resource] || 0) - unitsToTransfer);
        } else if (fromFacility.outputStorage && fromFacility.outputStorage[sourceConnection.resource]) {
            fromFacility.outputStorage[sourceConnection.resource] = Math.max(0, Math.floor(fromFacility.outputStorage[sourceConnection.resource]) - unitsToTransfer);
        }
        
        sourceConnection.lastTransferTime = now;
        
        // Равномерное распределение по выходам: выдаем по кругу (round-robin)
        if (typeof splitterElement.nextOutputCursor !== 'number') {
            splitterElement.nextOutputCursor = 0;
        }
        const targetOutput = activeOutputs[splitterElement.nextOutputCursor % activeOutputs.length];
        splitterElement.nextOutputCursor = (splitterElement.nextOutputCursor + 1) % activeOutputs.length;
        
        const toFacility = facilities.find(f => f.id === targetOutput.to);
        if (!toFacility) return;
        
        const onAnimationComplete = () => {
            toFacility.storage[targetOutput.resource] = Math.floor(toFacility.storage[targetOutput.resource] || 0) + unitsToTransfer;
            updateFacilityDisplay(toFacility);
            saveMapState();
        };

        // Показываем движение ДО разделителя отдельной анимацией (входной сегмент).
        // Иначе визуально кажется, что ресурс появляется уже после разделителя.
        const splitterInputVisualConnection = {
            ...sourceConnection,
            id: `${sourceConnection.id}_splitter_input_visual`,
            pathPoints: Array.isArray(sourceConnection.pathPoints)
                ? sourceConnection.pathPoints.map(p => ({ x: p.x, y: p.y }))
                : [],
            pathElements: []
        };
        
        createResourceTransportAnimation(
            splitterInputVisualConnection,
            unitsToTransfer,
            () => createResourceTransportAnimation(targetOutput, unitsToTransfer, onAnimationComplete)
        );
        
        // Показываем текущую загрузку по всем выходам разделителя
        activeOutputs.forEach(conn => {
            conn.currentRate = Math.floor((conn.rate || 100) / Math.max(1, activeOutputs.length));
        });
    }
}

// Обработка движения ресурсов по пути конвеера
function processResourcesOnPath(connection, isPathIntact) {
    if (!connection.resourcesOnPath || connection.resourcesOnPath.length === 0) {
        connection.currentRate = 0;
        return;
    }
    
    // Получаем полный путь соединения (включая все сегменты через мосты)
    const fullPathPoints = getFullPathForConnection(connection);
    
    if (!fullPathPoints || fullPathPoints.length < 2) {
        connection.resourcesOnPath = [];
        return;
    }
    
    // Вычисляем длину полного пути
    let totalPathLength = 0;
    for (let i = 0; i < fullPathPoints.length - 1; i++) {
        const p1 = fullPathPoints[i];
        const p2 = fullPathPoints[i + 1];
        totalPathLength += Math.sqrt(
            Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2)
        );
    }
    
    if (totalPathLength === 0) return;
    
    // Скорость движения ресурсов (пикселей в секунду)
    const speed = 10; // пикселей/сек
    const deltaTime = 1; // 1 секунда (шаг симуляции)
    const distancePerStep = speed * deltaTime;
    const progressPerStep = distancePerStep / totalPathLength;
    
    // Обрабатываем каждый ресурс на пути
    const resourcesToRemove = [];
    
    for (let i = 0; i < connection.resourcesOnPath.length; i++) {
        const resource = connection.resourcesOnPath[i];
        
        // Проверяем, не уперся ли ресурс в другой ресурс впереди
        let canMove = true;
        let nextResourcePosition = 1.0; // Конец пути
        
        // Ищем ближайший ресурс впереди
        for (let j = 0; j < connection.resourcesOnPath.length; j++) {
            if (i !== j && connection.resourcesOnPath[j].position > resource.position) {
                const distance = connection.resourcesOnPath[j].position - resource.position;
                if (distance < 0.05) { // Минимальное расстояние между ресурсами (5% пути)
                    canMove = false;
                    if (connection.resourcesOnPath[j].position < nextResourcePosition) {
                        nextResourcePosition = connection.resourcesOnPath[j].position;
                    }
                }
            }
        }
        
        // Если путь разорван, ресурс останавливается на месте
        if (!isPathIntact) {
            canMove = false;
        }
        
        if (canMove) {
            // Двигаем ресурс вперед
            resource.position = Math.min(1.0, resource.position + progressPerStep);
            
            // Если ресурс дошел до конца пути
            if (resource.position >= 1.0) {
                // Передаем ресурс получателю
                const toFacility = facilities.find(f => f.id === connection.to);
                if (toFacility) {
                    if (!toFacility.storage) {
                        toFacility.storage = {};
                    }
                    toFacility.storage[connection.resource] = Math.floor(toFacility.storage[connection.resource] || 0) + 1;
                    updateFacilityDisplay(toFacility);
                }
                
                resourcesToRemove.push(i);
            }
        } else {
            // Ресурс уперся - останавливаем его
            if (!isPathIntact) {
                // Если путь разорван, ресурс остается на месте
                connection.isBlocked = true;
            }
        }
    }
    
    // Удаляем ресурсы, дошедшие до конца
    for (let i = resourcesToRemove.length - 1; i >= 0; i--) {
        connection.resourcesOnPath.splice(resourcesToRemove[i], 1);
    }
    
    // Проверяем, не переполнен ли конвеер
    const maxResourcesOnPath = Math.floor(totalPathLength / 20); // Максимум ресурсов на пути
    if (connection.resourcesOnPath.length >= maxResourcesOnPath) {
        connection.isBlocked = true;
    } else if (isPathIntact) {
        connection.isBlocked = false;
    }
    
    // Обновляем текущую скорость
    if (connection.resourcesOnPath.length > 0) {
        connection.currentRate = Math.floor((connection.resourcesOnPath.length / maxResourcesOnPath) * (connection.rate || 100));
    } else {
        connection.currentRate = 0;
    }
}

// Проверка целостности пути конвеера
function isConnectionPathIntact(connection) {
    if (isConnectionPathBroken(connection)) {
        return false;
    }
    
    // Проверяем, что все структуры на пути существуют
    const fromFacility = facilities.find(f => f.id === connection.from);
    const toFacility = facilities.find(f => f.id === connection.to);
    
    if (!fromFacility || !toFacility) {
        return false; // Начальная или конечная структура отсутствует
    }
    
    // Проверяем наличие всех промежуточных элементов (мостов, разделителей)
    if (connection.pathElements && connection.pathElements.length > 0) {
        for (let i = 0; i < connection.pathElements.length; i++) {
            const elementId = connection.pathElements[i];
            const element = window.conveyorElements?.find(e => e.id === elementId);
            if (!element) {
                return false; // Элемент пути отсутствует - конвеер разорван
            }
        }
    }
    
    return true;
}

function isConnectionVisuallyPresent(connection, mapContainer) {
    if (!connection || !mapContainer) return false;
    
    const fromFacility = facilities.find(f => f.id === connection.from);
    const toFacility = facilities.find(f => f.id === connection.to);
    if (!fromFacility || !toFacility) return false;
    
    const fromElement = document.getElementById(fromFacility.id);
    const toElement = document.getElementById(toFacility.id);
    if (!fromElement || !toElement) return false;
    
    const pathPoints = getFullPathForConnection(connection) || connection.pathPoints;
    const hasPointPath = Array.isArray(pathPoints) && pathPoints.length >= 2;
    
    if (hasPointPath) {
        const d = buildPathDataWithDeletedSegments(pathPoints, connection.deletedSegments);
        if (!d) return false;
    } else {
        const anchors = getConnectionAnchorPoints(connection, mapContainer);
        if (!anchors) return false;
        const dx = anchors.end.x - anchors.start.x;
        const dy = anchors.end.y - anchors.start.y;
        if (Math.sqrt(dx * dx + dy * dy) < 10) return false;
    }
    
    const mapRect = mapContainer.getBoundingClientRect();
    const isInputToSplitter =
        Array.isArray(connection.pathElements) &&
        connection.pathElements.length > 0 &&
        !connection.splitterId &&
        !!window.conveyorElements?.find(e =>
            e.id === connection.pathElements[connection.pathElements.length - 1] &&
            e.elementType === 'splitter'
        );

    if (isInputToSplitter) {
        const splitterId = connection.pathElements[connection.pathElements.length - 1];
        const splitterInputPort = document.getElementById(`${splitterId}_input_port`);
        // Порт разделителя создается в renderConveyorElements() позже по циклу updateConnections().
        // До его появления не считаем связь "невизуальной", иначе входная линия удалится преждевременно.
        if (!splitterInputPort) return true;
        if (!hasPointPath) return false;
        
        const lastPoint = pathPoints[pathPoints.length - 1];
        const splitterRect = splitterInputPort.getBoundingClientRect();
        const splitterX = splitterRect.left - mapRect.left + splitterRect.width / 2;
        const splitterY = splitterRect.top - mapRect.top + splitterRect.height / 2;
        const distToSplitterInput = Math.hypot(lastPoint.x - splitterX, lastPoint.y - splitterY);
        return distToSplitterInput <= 40;
    }
    
    const toPortIndex = typeof connection.toPortIndex === 'number' ? connection.toPortIndex : 0;
    const toPort = toElement.querySelector(`.facility-port.input-port[data-port-index="${toPortIndex}"]`);
    if (!toPort) return false;
    
    if (!hasPointPath) {
        return true;
    }
    
    const lastPoint = pathPoints[pathPoints.length - 1];
    const toPortRect = toPort.getBoundingClientRect();
    const toPortX = toPortRect.left - mapRect.left + toPortRect.width / 2;
    const toPortY = toPortRect.top - mapRect.top + toPortRect.height / 2;
    const distToEnd = Math.hypot(lastPoint.x - toPortX, lastPoint.y - toPortY);
    if (distToEnd > 40) return false;
    
    // Для связей разделителя начало пути не обязано совпадать с from-портом структуры.
    if (connection.splitterId) {
        return true;
    }
    
    const fromPortIndex = typeof connection.fromPortIndex === 'number' ? connection.fromPortIndex : 0;
    const fromPort = fromElement.querySelector(`.facility-port.output-port[data-port-index="${fromPortIndex}"]`);
    if (!fromPort) return false;
    
    const firstPoint = pathPoints[0];
    const fromPortRect = fromPort.getBoundingClientRect();
    const fromPortX = fromPortRect.left - mapRect.left + fromPortRect.width / 2;
    const fromPortY = fromPortRect.top - mapRect.top + fromPortRect.height / 2;
    const distToStart = Math.hypot(firstPoint.x - fromPortX, firstPoint.y - fromPortY);
    
    return distToStart <= 40;
}

function removeNonVisualConnections(mapContainer) {
    if (!mapContainer || !Array.isArray(connections) || connections.length === 0) {
        return;
    }
    
    const removedIds = [];
    connections = connections.filter((connection) => {
        if (isConnectionVisuallyPresent(connection, mapContainer)) {
            return true;
        }
        removedIds.push(connection.id);
        return false;
    });
    
    if (removedIds.length === 0) return;
    
    removedIds.forEach((id) => {
        document.querySelectorAll(`[data-connection-id="${id}"]`).forEach(el => el.remove());
    });
}

// Вставить мост в точку пересечения (автоматически, не как структуру)
function insertBridgeAtPoint(connection, point, segmentIndex) {
    if (!connection.pathPoints || connection.pathPoints.length < 2) return;
    
    // Создаем мост как элемент пути (не структуру)
    const bridgeId = `bridge_${Date.now()}_${Math.random()}`;
    
    // Вычисляем угол поворота по направлению потока
    const prevPoint = connection.pathPoints[segmentIndex];
    const nextPoint = connection.pathPoints[segmentIndex + 1];
    let angle = 0;
    if (prevPoint && nextPoint) {
        const dx = nextPoint.x - prevPoint.x;
        const dy = nextPoint.y - prevPoint.y;
        angle = Math.atan2(dy, dx) * 180 / Math.PI;
    }
    
    // Создаем элемент моста для отображения
    const bridgeElement = {
        id: bridgeId,
        type: 'conveyor_element',
        elementType: 'bridge',
        icon: '🌉',
        x: point.x,
        y: point.y,
        angle: angle,
        connectionId: connection.id
    };
    
    // Сохраняем информацию о мосте в соединении
    if (!connection.pathElements) {
        connection.pathElements = [];
    }
    connection.pathElements.push(bridgeId);
    
    // Сохраняем элементы пути в глобальном массиве
    if (!window.conveyorElements) {
        window.conveyorElements = [];
    }
    window.conveyorElements.push(bridgeElement);
    
    // Разбиваем путь на две части: до моста и после моста
    const pathBefore = connection.pathPoints.slice(0, segmentIndex + 1);
    const pathAfter = connection.pathPoints.slice(segmentIndex + 1);
    
    // Добавляем точку моста в оба пути
    pathBefore.push(point);
    pathAfter.unshift(point);
    
    // Обновляем путь текущего соединения (до моста)
    connection.pathPoints = pathBefore;
    
    // Создаем новое соединение от моста к конечной точке
    const toFacility = facilities.find(f => f.id === connection.to);
    if (toFacility) {
        const bridgeConnection = {
            id: `conn_${Date.now()}_${Math.random()}`,
            from: connection.from, // Оставляем исходный источник
            to: connection.to,
            resource: connection.resource,
            rate: connection.rate,
            currentRate: 0,
            isBlocked: false,
            lastTransferTime: 0,
            pathPoints: pathAfter,
            fromPortIndex: connection.fromPortIndex,
            toPortIndex: connection.toPortIndex,
            pathElements: [bridgeId] // Сохраняем ID моста в новом соединении
        };
        connections.push(bridgeConnection);
    }
    
    // Обновляем отображение
    updateConnections();
}

// Показать модальное окно выбора ресурса
function showResourceSelectionModal(fromFacility, toFacility, availableResources) {
    // Создаем модальное окно если его нет
    let modal = document.getElementById('resource-selection-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'resource-selection-modal';
        modal.className = 'modal';
        modal.style.display = 'none';
        document.body.appendChild(modal);
    }
    
    const modalContent = document.createElement('div');
    modalContent.className = 'modal-content';
    modalContent.style.maxWidth = '400px';
    
    // По умолчанию используем выбор ресурса для связи; для настройки порта будет отдельная функция
    modalContent.innerHTML = `
        <h2>Выберите ресурс для передачи</h2>
        <div class="resource-selection-list">
            ${availableResources.map(resource => `
                <div class="resource-selection-item" onclick="selectResourceForConnection('${fromFacility.id}', '${toFacility.id}', '${resource}')">
                    <span class="resource-icon">${getResourceIcon(resource)}</span>
                    <span>${getResourceName(resource)}</span>
                    <span class="resource-amount">(${Math.floor((fromFacility.storage || {})[resource] || 0)} ед.)</span>
                </div>
            `).join('')}
        </div>
        <button class="btn btn-secondary" onclick="closeResourceSelectionModal()" style="margin-top: 15px;">Отмена</button>
    `;
    
    modal.innerHTML = '';
    modal.appendChild(modalContent);
    modal.style.display = 'flex';
}

// Закрыть модальное окно выбора ресурса
function closeResourceSelectionModal() {
    const modal = document.getElementById('resource-selection-modal');
    if (modal) {
        modal.style.display = 'none';
    }
}

// Выбрать ресурс для связи
function selectResourceForConnection(fromFacilityId, toFacilityId, resource) {
    const fromFacility = facilities.find(f => f.id === fromFacilityId);
    const toFacility = facilities.find(f => f.id === toFacilityId);
    
    if (!fromFacility || !toFacility) return;
    
    createConnectionWithResource(fromFacility, toFacility, resource, 100);
    closeResourceSelectionModal();
}

// Выбор ресурса для точки выхода (меню у порта)
function showOutputPortResourceSelection(facility, portIndex, availableResources) {
    let modal = document.getElementById('resource-selection-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'resource-selection-modal';
        modal.className = 'modal';
        modal.style.display = 'none';
        document.body.appendChild(modal);
    }
    
    const modalContent = document.createElement('div');
    modalContent.className = 'modal-content';
    modalContent.style.maxWidth = '400px';
    
    modalContent.innerHTML = `
        <h2>Ресурс для точки выхода #${portIndex + 1}</h2>
        <div class="resource-selection-list">
            ${availableResources.map(resource => {
                // Экранируем кавычки и обратные слеши в resource для безопасного использования в onclick
                const safeResource = resource.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
                const safeFacilityId = facility.id.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
                return `
                <div class="resource-selection-item" onclick="window.selectResourceForOutputPort('${safeFacilityId}', ${portIndex}, '${safeResource}')">
                    <span class="resource-icon">${getResourceIcon(resource)}</span>
                    <span>${getResourceName(resource)}</span>
                </div>
            `;
            }).join('')}
        </div>
        <button class="btn btn-secondary" onclick="window.closeResourceSelectionModal()" style="margin-top: 15px;">Отмена</button>
    `;
    
    modal.innerHTML = '';
    modal.appendChild(modalContent);
    modal.style.display = 'flex';
}

function selectResourceForOutputPort(facilityId, portIndex, resource) {
    try {
        const facility = facilities.find(f => f.id === facilityId);
        if (!facility) {
            console.error('Структура не найдена:', facilityId);
            alert('Ошибка: структура не найдена');
            return;
        }
        
        if (!facility.outputPortResources) {
            facility.outputPortResources = {};
        }
        facility.outputPortResources[portIndex] = resource;
        
        console.log(`Ресурс ${resource} установлен для точки выхода #${portIndex + 1} структуры ${facilityId}`);
        
        // Обновляем все существующие конвееры от этой точки выхода
        connections.forEach(conn => {
            if (conn.from === facilityId && conn.fromPortIndex === portIndex) {
                conn.resource = resource;
            }
        });
        
        updateConnections();
        saveMapState();
        closeResourceSelectionModal();
        
        // Показываем подтверждение
        alert(`Ресурс "${getResourceName(resource)}" установлен для точки выхода #${portIndex + 1}`);
    } catch (error) {
        console.error('Ошибка при выборе ресурса для точки выхода:', error);
        alert('Ошибка при выборе ресурса: ' + error.message);
    }
}

// Функции для модального окна связи удалены - связи создаются автоматически с фиксированной скоростью

// Получить полный путь соединения, включая все промежуточные сегменты через мосты
function getFullPathForConnection(connection) {
    if (!connection.pathPoints || connection.pathPoints.length === 0) {
        return null;
    }
    
    // Если нет промежуточных элементов, возвращаем текущий путь
    if (!connection.pathElements || connection.pathElements.length === 0) {
        return connection.pathPoints;
    }
    
    // Собираем полный путь, проходя через все промежуточные соединения
    const fullPath = [...connection.pathPoints];
    
    // Находим все соединения, которые являются продолжением этого пути
    // Они имеют тот же from, to, resource и содержат элементы пути этого соединения
    const pathElementIds = connection.pathElements;
    
    // Находим следующее соединение, которое начинается с последнего элемента пути
    let currentConnection = connection;
    let lastElementId = pathElementIds[pathElementIds.length - 1];
    const visitedConnectionIds = new Set([connection.id]);
    
    const pointsAreNear = (p1, p2, epsilon = 1.5) => {
        if (!p1 || !p2) return false;
        const dx = p1.x - p2.x;
        const dy = p1.y - p2.y;
        return Math.sqrt(dx * dx + dy * dy) <= epsilon;
    };
    
    // Ищем соединения, которые продолжают путь
    while (lastElementId) {
        // Ищем соединение, которое начинается с этого элемента
        const nextConnection = connections.find(conn => 
            conn.from === connection.from && 
            conn.to === connection.to &&
            conn.resource === connection.resource &&
            conn.pathElements && 
            conn.pathElements.length > 0 &&
            conn.pathElements[0] === lastElementId &&
            Array.isArray(currentConnection.pathPoints) &&
            currentConnection.pathPoints.length > 0 &&
            Array.isArray(conn.pathPoints) &&
            conn.pathPoints.length > 0 &&
            // Продолжение должно реально стыковаться с концом текущего сегмента.
            // Иначе можно случайно подцепить "предыдущий" сегмент и получить поток назад.
            pointsAreNear(
                currentConnection.pathPoints[currentConnection.pathPoints.length - 1],
                conn.pathPoints[0]
            ) &&
            !visitedConnectionIds.has(conn.id)
        );
        
        if (nextConnection && nextConnection.pathPoints && nextConnection.pathPoints.length > 1) {
            visitedConnectionIds.add(nextConnection.id);
            
            // Добавляем путь после элемента (пропуская первую точку, так как она уже есть)
            const pathAfterElement = nextConnection.pathPoints.slice(1);
            fullPath.push(...pathAfterElement);
            
            // Обновляем для следующей итерации
            if (nextConnection.pathElements && nextConnection.pathElements.length > 0) {
                lastElementId = nextConnection.pathElements[nextConnection.pathElements.length - 1];
                currentConnection = nextConnection;
            } else {
                lastElementId = null;
            }
        } else {
            lastElementId = null;
        }
    }
    
    return fullPath;
}

// Создание анимации транспортировки для одной единицы ресурса (чистый JS, без SMIL)
function createResourceTransportAnimation(connection, units, onCompleteCallback, startPosition = 0) {
    // Ограничение количества одновременных анимаций
    if (activeAnimations.size >= MAX_CONCURRENT_ANIMATIONS) {
        // Если слишком много анимаций, просто регистрируем ресурс без анимации
        if (onCompleteCallback && typeof onCompleteCallback === 'function') {
            onCompleteCallback();
        }
        return;
    }
    
    // Добавляем ID анимации в набор активных
    const animationId = `${connection.id}_${Date.now()}_${Math.random()}`;
    activeAnimations.add(animationId);
    
    try {
        // Используем кэшированный элемент
        if (!cachedElements.resourceSvg) {
            cachedElements.resourceSvg = document.getElementById('resource-connections');
        }
        const resourceSvg = cachedElements.resourceSvg;
        if (!resourceSvg) {
            activeAnimations.delete(animationId);
            return;
        }
        
        const fromFacility = facilities.find(f => f.id === connection.from);
        const toFacility = facilities.find(f => f.id === connection.to);
        if (!fromFacility || !toFacility) {
            activeAnimations.delete(animationId);
            return;
        }
        
        // Получаем полный путь соединения (включая все сегменты через мосты)
        const fullPathPoints = getFullPathForConnection(connection);
        
        // Ищем путь для анимации
        // Используем getElementById вместо querySelector, так как ID может содержать точки
        let pathElement = document.getElementById(`path_${connection.id}`);
        // Если не найден через getElementById, пробуем найти в SVG
        if (!pathElement) {
            pathElement = resourceSvg.querySelector(`[id="path_${connection.id}"]`);
        }
        
        // Если путь не найден, но это не временная связь от шахты, 
        // значит путь был удален при updateConnections - нужно пересоздать его
        if (!pathElement && !connection.id.startsWith('temp_mining_')) {
            // Пересоздаем путь для анимации на основе полного пути или координат
            const mapContainer = document.getElementById('map-container');
            const fromElement = document.getElementById(fromFacility.id);
            const toElement = document.getElementById(toFacility.id);
            
            if (fromElement && toElement) {
                const mapRect = mapContainer.getBoundingClientRect();
                const fromRect = fromElement.getBoundingClientRect();
                const toRect = toElement.getBoundingClientRect();
                
                let d;
                if (fullPathPoints && fullPathPoints.length > 0) {
                    // Используем полный путь (включая все сегменты через мосты)
                    d = `M ${fullPathPoints[0].x} ${fullPathPoints[0].y}`;
                    for (let i = 1; i < fullPathPoints.length; i++) {
                        d += ` L ${fullPathPoints[i].x} ${fullPathPoints[i].y}`;
                    }
                } else if (connection.pathPoints && connection.pathPoints.length > 0) {
                    // Fallback: используем сохраненные точки пути текущего соединения
                    d = `M ${connection.pathPoints[0].x} ${connection.pathPoints[0].y}`;
                    for (let i = 1; i < connection.pathPoints.length; i++) {
                        d += ` L ${connection.pathPoints[i].x} ${connection.pathPoints[i].y}`;
                    }
                } else {
                    // Создаем прямой путь
                    const fromX = fromRect.left - mapRect.left + fromRect.width / 2;
                    const fromY = fromRect.top - mapRect.top + fromRect.height / 2;
                    const toX = toRect.left - mapRect.left + toRect.width / 2;
                    const toY = toRect.top - mapRect.top + toRect.height / 2;
                    
                    const facilityRadius = 35;
                    const dx = toX - fromX;
                    const dy = toY - fromY;
                    const angle = Math.atan2(dy, dx);
                    const startX = fromX + Math.cos(angle) * facilityRadius;
                    const startY = fromY + Math.sin(angle) * facilityRadius;
                    const endX = toX - Math.cos(angle) * facilityRadius;
                    const endY = toY - Math.sin(angle) * facilityRadius;
                    
                    d = `M ${startX} ${startY} L ${endX} ${endY}`;
                }
                
                pathElement = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                pathElement.setAttribute('d', d);
                pathElement.setAttribute('id', `path_${connection.id}`);
                pathElement.setAttribute('data-connection-id', connection.id);
                pathElement.setAttribute('stroke', 'transparent');
                pathElement.setAttribute('stroke-width', '1');
                pathElement.setAttribute('fill', 'none');
                pathElement.style.pointerEvents = 'none';
                resourceSvg.appendChild(pathElement);
            }
        } else if (pathElement && fullPathPoints && fullPathPoints.length > 0) {
            // Если путь найден, но есть полный путь с мостами, обновляем его
            let d = `M ${fullPathPoints[0].x} ${fullPathPoints[0].y}`;
            for (let i = 1; i < fullPathPoints.length; i++) {
                d += ` L ${fullPathPoints[i].x} ${fullPathPoints[i].y}`;
            }
            pathElement.setAttribute('d', d);
        }
        
        // Для временных связей от шахт создаем путь динамически
        if (!pathElement && connection.id.startsWith('temp_mining_')) {
            // Создаем временный путь для анимации от шахты к центру
            const mapContainer = document.getElementById('map-container');
            const fromElement = document.getElementById(fromFacility.id);
            const toElement = document.getElementById(toFacility.id);
            
            if (!fromElement || !toElement) return;
            
            const mapRect = mapContainer.getBoundingClientRect();
            const fromRect = fromElement.getBoundingClientRect();
            const toRect = toElement.getBoundingClientRect();
            
            const fromX = fromRect.left - mapRect.left + fromRect.width / 2;
            const fromY = fromRect.top - mapRect.top + fromRect.height / 2;
            const toX = toRect.left - mapRect.left + toRect.width / 2;
            const toY = toRect.top - mapRect.top + toRect.height / 2;
            
            const facilityRadius = 35;
            const dx = toX - fromX;
            const dy = toY - fromY;
            const angle = Math.atan2(dy, dx);
            const startX = fromX + Math.cos(angle) * facilityRadius;
            const startY = fromY + Math.sin(angle) * facilityRadius;
            const endX = toX - Math.cos(angle) * facilityRadius;
            const endY = toY - Math.sin(angle) * facilityRadius;
            
            // Создаем временный путь
            pathElement = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            const d = `M ${startX} ${startY} L ${endX} ${endY}`;
            pathElement.setAttribute('d', d);
            pathElement.setAttribute('id', `path_${connection.id}`);
            pathElement.setAttribute('stroke', 'transparent');
            pathElement.setAttribute('stroke-width', '1');
            pathElement.setAttribute('fill', 'none');
            pathElement.style.pointerEvents = 'none';
            resourceSvg.appendChild(pathElement);
        }
        
        if (!pathElement) {
            // console.warn('Путь не найден для анимации ресурса:', connection.id, connection.resource);
            activeAnimations.delete(animationId);
            return;
        }
        
        // Получаем иконку для ресурса
        const resourceIcon = getResourceIcon(connection.resource);
        if (!resourceIcon) {
            // console.warn('Иконка ресурса не найдена:', connection.resource);
        }
        
        // Фиксированная скорость перемещения ресурса: 2 мм/сек
        // При 96 DPI: 2 мм ≈ 7.56 пикселей/сек, округляем до 8 пикселей/сек для видимости
        // Используем 10 пикселей/сек для лучшей видимости анимации
        const fixedSpeedPixelsPerSecond = 10; // пикселей в секунду (примерно 2.6 мм/сек)
        
        // Добавляем фильтр тени для SVG (если еще не добавлен)
        let shadowFilter = resourceSvg.querySelector('#shadow-filter');
        if (!shadowFilter) {
            const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
            defs.id = 'shadow-filter';
            const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
            filter.setAttribute('id', 'shadow');
            filter.setAttribute('x', '-50%');
            filter.setAttribute('y', '-50%');
            filter.setAttribute('width', '200%');
            filter.setAttribute('height', '200%');
            
            const feGaussianBlur = document.createElementNS('http://www.w3.org/2000/svg', 'feGaussianBlur');
            feGaussianBlur.setAttribute('in', 'SourceAlpha');
            feGaussianBlur.setAttribute('stdDeviation', '2');
            
            const feOffset = document.createElementNS('http://www.w3.org/2000/svg', 'feOffset');
            feOffset.setAttribute('dx', '0');
            feOffset.setAttribute('dy', '2');
            feOffset.setAttribute('result', 'offsetblur');
            
            const feComponentTransfer = document.createElementNS('http://www.w3.org/2000/svg', 'feComponentTransfer');
            feComponentTransfer.setAttribute('in', 'offsetblur');
            const feFuncA = document.createElementNS('http://www.w3.org/2000/svg', 'feFuncA');
            feFuncA.setAttribute('type', 'linear');
            feFuncA.setAttribute('slope', '0.3');
            feComponentTransfer.appendChild(feFuncA);
            
            const feMerge = document.createElementNS('http://www.w3.org/2000/svg', 'feMerge');
            const feMergeNode1 = document.createElementNS('http://www.w3.org/2000/svg', 'feMergeNode');
            feMergeNode1.setAttribute('in', 'offsetblur');
            const feMergeNode2 = document.createElementNS('http://www.w3.org/2000/svg', 'feMergeNode');
            feMergeNode2.setAttribute('in', 'SourceGraphic');
            feMerge.appendChild(feMergeNode1);
            feMerge.appendChild(feMergeNode2);
            
            filter.appendChild(feGaussianBlur);
            filter.appendChild(feOffset);
            filter.appendChild(feComponentTransfer);
            filter.appendChild(feMerge);
            defs.appendChild(filter);
            resourceSvg.appendChild(defs);
        }
        
        // Создаем одну анимированную группу для этой порции ресурса
        const animatedGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        animatedGroup.setAttribute('class', 'resource-transport');
        animatedGroup.setAttribute('data-connection-id', connection.id);
        animatedGroup.setAttribute('data-resource', connection.resource);
        animatedGroup.setAttribute('data-batch-id', `${Date.now()}_${Math.random()}`);
        // Убеждаемся, что группа видима и поверх других элементов
        animatedGroup.style.pointerEvents = 'none';
        animatedGroup.style.opacity = '1';
        
        // Круг
        const backgroundCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        backgroundCircle.setAttribute('r', '14');
        backgroundCircle.setAttribute('fill', '#ffffff');
        backgroundCircle.setAttribute('opacity', '1'); // Полная непрозрачность
        backgroundCircle.setAttribute('stroke', '#28a745');
        backgroundCircle.setAttribute('stroke-width', '3');
        backgroundCircle.setAttribute('filter', 'url(#shadow)');
        animatedGroup.appendChild(backgroundCircle);
        
        // Иконка ресурса
        const iconText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        iconText.setAttribute('x', '0');
        iconText.setAttribute('y', '0');
        iconText.setAttribute('text-anchor', 'middle');
        iconText.setAttribute('dominant-baseline', 'central');
        iconText.setAttribute('font-size', '18');
        iconText.setAttribute('font-family', 'Arial, sans-serif');
        iconText.setAttribute('fill', '#000000'); // Черный цвет для иконки
        iconText.setAttribute('opacity', '1'); // Полная непрозрачность
        iconText.textContent = resourceIcon;
        animatedGroup.appendChild(iconText);
        
        resourceSvg.appendChild(animatedGroup);
        
        // JS-анимация вдоль пути
        const totalLength = typeof pathElement.getTotalLength === 'function'
            ? pathElement.getTotalLength()
            : null;
        
        if (!totalLength || totalLength === 0) {
            // Если не можем вычислить длину пути — просто убираем маркер
            if (animatedGroup.parentNode) {
                animatedGroup.remove();
            }
            return;
        }
        
        // Рассчитываем длительность анимации на основе длины пути и фиксированной скорости
        // Длительность (в секундах) = длина пути (в пикселях) / скорость (в пикселях/сек)
        const animationDurationSeconds = totalLength / fixedSpeedPixelsPerSecond;
        const animationDuration = animationDurationSeconds * 1000; // в миллисекундах
        
        // Минимальная длительность для видимости анимации (0.5 секунды)
        // Максимальная длительность для предотвращения слишком долгих анимаций (60 секунд)
        const minDuration = 500; // 0.5 секунды
        const maxDuration = 60000; // 60 секунд
        const finalDuration = Math.max(minDuration, Math.min(maxDuration, animationDuration));
        
        // Логирование отключено для оптимизации производительности
        // console.log(`Анимация ресурса ${connection.resource}: длина пути ${totalLength.toFixed(1)}px, скорость ${fixedSpeedPixelsPerSecond}px/s, длительность ${(finalDuration/1000).toFixed(2)}s`);
        
        const startTime = performance.now();
        
        // Устанавливаем начальную позицию сразу
        try {
            const startT = Math.max(0, Math.min(1, startPosition));
            const startPoint = pathElement.getPointAtLength(totalLength * startT);
            animatedGroup.setAttribute('transform', `translate(${startPoint.x}, ${startPoint.y})`);
        } catch (e) {
            // console.error('Ошибка при установке начальной позиции анимации:', e);
            if (animatedGroup.parentNode) {
                animatedGroup.remove();
            }
            activeAnimations.delete(animationId);
            return;
        }
        
        // Если startPosition указан, анимация начинается с этой позиции
        const startProgress = Math.max(0, Math.min(1, startPosition));
        const remainingProgress = 1 - startProgress;
        const adjustedDuration = finalDuration * remainingProgress;
        
        function step(now) {
            const elapsed = now - startTime;
            let t = adjustedDuration > 0 ? elapsed / adjustedDuration : 1;
            if (t > 1) t = 1;
            
            try {
                // Вычисляем позицию с учетом начальной позиции
                const currentProgress = startProgress + (remainingProgress * t);
                const point = pathElement.getPointAtLength(totalLength * currentProgress);
                animatedGroup.setAttribute('transform', `translate(${point.x}, ${point.y})`);
                
                if (t < 1) {
                    requestAnimationFrame(step);
                } else {
                    // Анимация завершена - ресурс доставлен
                    if (animatedGroup.parentNode) {
                        animatedGroup.remove();
                    }
                    // Удаляем ID анимации из набора активных
                    activeAnimations.delete(animationId);
                    // Вызываем callback для регистрации ресурса в хранилище получателя
                    if (onCompleteCallback && typeof onCompleteCallback === 'function') {
                        onCompleteCallback();
                    }
                }
            } catch (e) {
                // console.error('Ошибка в анимации шага:', e);
                if (animatedGroup.parentNode) {
                    animatedGroup.remove();
                }
                activeAnimations.delete(animationId);
            }
        }
        
        requestAnimationFrame(step);
    } catch (e) {
        // console.error('Ошибка в анимации ресурса:', connection, e);
        activeAnimations.delete(animationId);
    }
}

// Обновление отображения связей с правильным позиционированием и изгибом
function updateConnections() {
    const mapContainer = document.getElementById('map-container');
    if (!mapContainer) return;
    
    // Если визуально конвейера нет — считаем, что связи нет (без "флагов-заглушек").
    removeNonVisualConnections(mapContainer);
    
    // Удаляем только статические линии и подписи, но НЕ контейнер с анимациями
    document.querySelectorAll('.connection-label-container').forEach(cont => cont.remove());
    
    // Находим или создаём SVG для ресурсных связей (используем кэш)
    if (!cachedElements.resourceSvg) {
        cachedElements.resourceSvg = document.getElementById('resource-connections');
    }
    let resourceSvg = cachedElements.resourceSvg;
    if (!resourceSvg) {
        resourceSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        resourceSvg.setAttribute('class', 'connections-svg resource-connections');
        resourceSvg.setAttribute('id', 'resource-connections');
        resourceSvg.style.position = 'absolute';
        resourceSvg.style.left = '0';
        resourceSvg.style.top = '0';
        resourceSvg.style.width = '100%';
        resourceSvg.style.height = '100%';
        resourceSvg.style.pointerEvents = 'none';
        resourceSvg.style.zIndex = '5';
        mapContainer.appendChild(resourceSvg);
        cachedElements.resourceSvg = resourceSvg;
    }
    // Полностью перерисовываем ресурсные линии, чтобы не копились дубликаты.
    // Маркеры анимации не трогаем, иначе визуально "пропадает" перетекание ресурсов.
    resourceSvg.querySelectorAll('path[data-connection-id]').forEach(p => p.remove());
    
    // Находим или создаём SVG для энергетических связей
    let powerSvg = document.getElementById('power-connections');
    if (!powerSvg) {
        powerSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        powerSvg.setAttribute('class', 'connections-svg power-connections');
        powerSvg.setAttribute('id', 'power-connections');
        powerSvg.style.position = 'absolute';
        powerSvg.style.left = '0';
        powerSvg.style.top = '0';
        powerSvg.style.width = '100%';
        powerSvg.style.height = '100%';
        powerSvg.style.pointerEvents = 'none';
        powerSvg.style.zIndex = '4';
        mapContainer.appendChild(powerSvg);
    }
    // Полностью перерисовываем энергетические линии
    powerSvg.querySelectorAll('path[data-power-connection-id]').forEach(p => p.remove());
    powerSvg.querySelectorAll('.power-transport').forEach(p => p.remove());
    
    // Получаем актуальные размеры карты
    const mapRect = mapContainer.getBoundingClientRect();
    const facilityRadius = 35; // Радиус структуры в пикселях
    
    // Обрабатываем ресурсные связи
    // Группируем по НАПРАВЛЕННОЙ паре (from -> to), чтобы можно было
    // разложить до трёх конвееров по трём выходным/входным портам
    const directionalGroups = {};
    connections.forEach(conn => {
        const key = `${conn.from}->${conn.to}`;
        if (!directionalGroups[key]) {
            directionalGroups[key] = [];
        }
        directionalGroups[key].push(conn);
    });
    
    // Стрелки направления убраны
    
    Object.keys(directionalGroups).forEach(key => {
        const group = directionalGroups[key];
        const totalConnections = group.length;
        
        group.forEach((connection, index) => {
            const fromFacility = facilities.find(f => f.id === connection.from);
            const toFacility = facilities.find(f => f.id === connection.to);
            if (!fromFacility || !toFacility) return;
            
            const fromElement = document.getElementById(fromFacility.id);
            const toElement = document.getElementById(toFacility.id);
            if (!fromElement || !toElement) return;
            
            const mapRectAbs = mapContainer.getBoundingClientRect();
            
            // Используем визуальные порты: для hub - 5 портов, для остальных - 3
            // Если в связи зафиксированы индексы портов — используем их, иначе распределяем по индексу
            // fromFacility и toFacility уже объявлены выше, используем их
            const fromMaxPort = (fromFacility && fromFacility.type === 'hub') ? 4 : 2; // hub: 0-4, остальные: 0-2
            const toMaxPort = (toFacility && toFacility.type === 'hub') ? 4 : 2; // hub: 0-4, остальные: 0-2
            
            const fromPortIndex = typeof connection.fromPortIndex === 'number'
                ? connection.fromPortIndex
                : Math.min(index, fromMaxPort);
            const toPortIndex = typeof connection.toPortIndex === 'number'
                ? connection.toPortIndex
                : Math.min(index, toMaxPort);
            
            const fromPort = fromElement.querySelector(`.facility-port.output-port[data-port-index="${fromPortIndex}"]`);
            const toPort = toElement.querySelector(`.facility-port.input-port[data-port-index="${toPortIndex}"]`);
            
            let startX, startY, endX, endY;
            
            if (fromPort && toPort) {
                const fromPortRect = fromPort.getBoundingClientRect();
                const toPortRect = toPort.getBoundingClientRect();
                
                startX = fromPortRect.left - mapRectAbs.left + fromPortRect.width / 2;
                startY = fromPortRect.top - mapRectAbs.top + fromPortRect.height / 2;
                endX = toPortRect.left - mapRectAbs.left + toPortRect.width / 2;
                endY = toPortRect.top - mapRectAbs.top + toPortRect.height / 2;
            } else {
                // Fallback: соединяем центры структур
                const fromRect = fromElement.getBoundingClientRect();
                const toRect = toElement.getBoundingClientRect();
                const fromX = fromRect.left - mapRectAbs.left + fromRect.width / 2;
                const fromY = fromRect.top - mapRectAbs.top + fromRect.height / 2;
                const toX = toRect.left - mapRectAbs.left + toRect.width / 2;
                const toY = toRect.top - mapRectAbs.top + toRect.height / 2;
                startX = fromX;
                startY = fromY;
                endX = toX;
                endY = toY;
            }
            
            const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            let d;
            let labelX, labelY; // Координаты для метки
            
            // Если у связи есть сохраненный путь (нарисованный карандашом), используем его
            if (connection.pathPoints && connection.pathPoints.length > 0) {
                // Строим путь через все сохраненные точки (с учетом удаленных сегментов)
                d = buildPathDataWithDeletedSegments(connection.pathPoints, connection.deletedSegments);
                if (!d) {
                    return;
                }
                // Для метки используем среднюю точку пути
                const midIndex = Math.floor(connection.pathPoints.length / 2);
                labelX = connection.pathPoints[midIndex].x;
                labelY = connection.pathPoints[midIndex].y;
            } else {
                // Иначе используем автоматический путь с изгибом
                const dx = endX - startX;
                const dy = endY - startY;
                const distance = Math.sqrt(dx * dx + dy * dy);
                if (distance < 10) return;
                
                // Лёгкий изгиб для нескольких линий, чтобы они не слипались посередине
                const angle = Math.atan2(dy, dx);
                const midX = (startX + endX) / 2;
                const midY = (startY + endY) / 2;
                const perpAngle = angle + Math.PI / 2;
                const spread = 15; // расстояние «веера»
                const offset = (index - (totalConnections - 1) / 2) * spread;
                const controlX = midX + Math.cos(perpAngle) * offset;
                const controlY = midY + Math.sin(perpAngle) * offset;
                
                d = `M ${startX} ${startY} Q ${controlX} ${controlY} ${endX} ${endY}`;
                labelX = controlX;
                labelY = controlY;
            }
            
            path.setAttribute('d', d);
            
            let strokeColor = '#667eea';
            if (isConnectionPathBroken(connection)) {
                strokeColor = '#dc3545';
            } else if (connection.currentRate > 0) {
                strokeColor = '#28a745';
            } else if (connection.isBlocked) {
                strokeColor = '#dc3545';
            }
            
            path.setAttribute('stroke', strokeColor);
            path.setAttribute('stroke-width', '4');
            path.setAttribute('fill', 'none');
            path.setAttribute('stroke-dasharray', connection.currentRate > 0 ? '10,5' : 'none');
            path.setAttribute('data-connection-id', connection.id);
            path.setAttribute('id', `path_${connection.id}`);
            // Стрелки направления убраны
            // Метки и кнопки удаления убраны - удаление теперь в режиме удаления
            // Добавляем обработчик клика для удаления в режиме удаления
            path.style.cursor = 'pointer';
            path.style.pointerEvents = 'auto'; // Включаем pointer events для клика
            path.addEventListener('mousedown', (e) => {
                if (!connectionMode || deleteMode || e.button !== 0) return;
                if (!isConnectionPathBroken(connection)) return;
                
                const clickX = e.clientX - mapRectAbs.left;
                const clickY = e.clientY - mapRectAbs.top;
                const endpoint = resolveRepairEndpointFromLoosePoint(connection, clickX, clickY);
                if (!endpoint) return;
                
                e.preventDefault();
                e.stopPropagation();
                startConnectionRepairDraw(e, connection, endpoint);
            });
            path.addEventListener('click', (e) => {
                if (deleteMode) {
                    e.stopPropagation();
                    const clickX = e.clientX - mapRectAbs.left;
                    const clickY = e.clientY - mapRectAbs.top;
                    const canDeleteSegment = Array.isArray(connection.pathPoints) && connection.pathPoints.length > 2;
                    let segmentIndex = -1;
                    if (canDeleteSegment) {
                        segmentIndex = findNearestSegmentIndex(
                            connection.pathPoints,
                            clickX,
                            clickY,
                            connection.deletedSegments
                        );
                    }
                    
                    const action = askConveyorDeleteAction(canDeleteSegment && segmentIndex >= 0);
                    if (!action) return;
                    
                    if (action === 'segment' && segmentIndex >= 0) {
                        deleteConnectionSegment(connection.id, segmentIndex);
                        return;
                    }
                    
                    // Если сегмент не выбран/недоступен — удаляем весь конвейер
                    deleteConnection(connection.id);
                    return;
                }
            });
            
            resourceSvg.appendChild(path);
        });
    });
    
    // Обрабатываем энергетические связи
    powerConnections.forEach(powerConn => {
        const fromFacility = facilities.find(f => f.id === powerConn.from);
        const toFacility = facilities.find(f => f.id === powerConn.to);
        
        if (!fromFacility || !toFacility) return;
        
        const fromElement = document.getElementById(fromFacility.id);
        const toElement = document.getElementById(toFacility.id);
        const mapRectAbs = mapContainer.getBoundingClientRect();
        const facilityRadius = 35;
        
        let fromX, fromY, toX, toY;
        
        if (fromElement && toElement) {
            const fromRect = fromElement.getBoundingClientRect();
            const toRect = toElement.getBoundingClientRect();
            
            fromX = fromRect.left - mapRectAbs.left + fromRect.width / 2;
            fromY = fromRect.top - mapRectAbs.top + fromRect.height / 2;
            toX = toRect.left - mapRectAbs.left + toRect.width / 2;
            toY = toRect.top - mapRectAbs.top + toRect.height / 2;
        } else {
            // Если элементы не отрисованы, используем процентные координаты
            const mapRect = mapContainer.getBoundingClientRect();
            fromX = (fromFacility.x / 100) * mapRect.width;
            fromY = (fromFacility.y / 100) * mapRect.height;
            toX = (toFacility.x / 100) * mapRect.width;
            toY = (toFacility.y / 100) * mapRect.height;
        }
        
        const dx = toX - fromX;
        const dy = toY - fromY;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        if (distance < facilityRadius * 2) return;
        
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        let d;
        let startX, startY, endX, endY;
        
        // Если у связи есть сохраненный путь (нарисованный карандашом), используем его
        if (powerConn.pathPoints && powerConn.pathPoints.length > 0) {
            // Строим путь через все сохраненные точки
            startX = powerConn.pathPoints[0].x;
            startY = powerConn.pathPoints[0].y;
            endX = powerConn.pathPoints[powerConn.pathPoints.length - 1].x;
            endY = powerConn.pathPoints[powerConn.pathPoints.length - 1].y;
            d = `M ${startX} ${startY}`;
            for (let i = 1; i < powerConn.pathPoints.length; i++) {
                d += ` L ${powerConn.pathPoints[i].x} ${powerConn.pathPoints[i].y}`;
            }
        } else {
            // Иначе используем автоматический прямой путь
            const angle = Math.atan2(dy, dx);
            startX = fromX + Math.cos(angle) * facilityRadius;
            startY = fromY + Math.sin(angle) * facilityRadius;
            endX = toX - Math.cos(angle) * facilityRadius;
            endY = toY - Math.sin(angle) * facilityRadius;
            d = `M ${startX} ${startY} L ${endX} ${endY}`;
        }
        
        path.setAttribute('d', d);
        
        let strokeColor = '#ffd700'; // Золотой цвет для энергии
        if (powerConn.currentPower > 0) {
            strokeColor = '#ffeb3b'; // Ярко-желтый при передаче
        }
        
        path.setAttribute('stroke', strokeColor);
        path.setAttribute('stroke-width', '6');
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke-dasharray', powerConn.currentPower > 0 ? '15,5' : 'none');
        path.setAttribute('data-power-connection-id', powerConn.id);
        path.setAttribute('id', `power_path_${powerConn.id}`);
        path.style.filter = 'drop-shadow(0 0 3px rgba(255, 215, 0, 0.8))';
        // Добавляем обработчик клика для удаления в режиме удаления
        path.style.cursor = 'pointer';
        path.style.pointerEvents = 'auto';
        path.addEventListener('click', (e) => {
            if (deleteMode) {
                e.stopPropagation();
                deletePowerConnection(powerConn.id);
            }
        });
        
        powerSvg.appendChild(path);
        
        // Добавляем анимированные элементы для визуализации передачи энергии
        if (powerConn.currentPower > 0) {
            const animationCount = Math.min(Math.max(Math.floor(powerConn.currentPower / 200), 1), 3);
            
            for (let i = 0; i < animationCount; i++) {
                const animatedCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
                animatedCircle.setAttribute('r', '8');
                animatedCircle.setAttribute('fill', '#ffeb3b');
                animatedCircle.setAttribute('opacity', '0.9');
                animatedCircle.setAttribute('class', 'power-transport');
                animatedCircle.setAttribute('data-power-connection-id', powerConn.id);
                animatedCircle.style.filter = 'drop-shadow(0 0 4px rgba(255, 235, 59, 1))';
                
                // Анимация движения вдоль пути
                const animateMotion = document.createElementNS('http://www.w3.org/2000/svg', 'animateMotion');
                animateMotion.setAttribute('dur', `${Math.max(1.5 - (powerConn.currentPower / 1000), 0.4)}s`);
                animateMotion.setAttribute('repeatCount', 'indefinite');
                animateMotion.setAttribute('begin', `${i * (1 / animationCount)}s`);
                
                const mpath = document.createElementNS('http://www.w3.org/2000/svg', 'mpath');
                mpath.setAttributeNS('http://www.w3.org/1999/xlink', 'href', `#power_path_${powerConn.id}`);
                animateMotion.appendChild(mpath);
                animatedCircle.appendChild(animateMotion);
                
                powerSvg.appendChild(animatedCircle);
            }
        }
        
        // Метки и кнопки удаления убраны - удаление теперь в режиме удаления
    });
    // Отображаем элементы конвеера (мосты, разделители)
    renderConveyorElements();
    
    // Убедимся, что SVG находятся поверх фона, но под зданиями
    if (resourceSvg && resourceSvg.parentNode !== mapContainer) {
        mapContainer.appendChild(resourceSvg);
    }
    if (powerSvg && powerSvg.parentNode !== mapContainer) {
        mapContainer.appendChild(powerSvg);
    }
}

// Отображение элементов конвеера (мосты, разделители)
function renderConveyorElements() {
    const mapContainer = document.getElementById('map-container');
    if (!mapContainer) return;
    
    // Всегда сначала очищаем DOM от старых элементов, даже если массив пустой
    clearConveyorElementsFromDom();
    sanitizeConveyorElements();
    
    if (!window.conveyorElements || window.conveyorElements.length === 0) return;
    
    // Отображаем каждый элемент
    window.conveyorElements.forEach(element => {
        const elementDiv = document.createElement('div');
        elementDiv.className = 'conveyor-element';
        elementDiv.id = element.id;
        elementDiv.style.position = 'absolute';
        elementDiv.style.left = `${element.x}px`;
        elementDiv.style.top = `${element.y}px`;
        elementDiv.style.width = '30px';
        elementDiv.style.height = '30px';
        elementDiv.style.fontSize = '20px';
        elementDiv.style.textAlign = 'center';
        elementDiv.style.lineHeight = '30px';
        elementDiv.style.transform = `translate(-50%, -50%) rotate(${element.angle || 0}deg)`;
        elementDiv.style.zIndex = deleteMode ? '35' : '15'; // В режиме удаления выше портов
        elementDiv.style.pointerEvents = deleteMode ? 'auto' : 'none';
        elementDiv.textContent = element.icon;
        elementDiv.setAttribute('data-element-type', element.elementType);
        elementDiv.setAttribute('data-connection-id', element.connectionId);
        
        // Добавляем обработчик клика для удаления в режиме удаления
        if (deleteMode) {
            elementDiv.style.cursor = 'pointer';
            elementDiv.style.border = '2px solid #f44336';
            elementDiv.style.boxShadow = '0 0 10px rgba(244, 67, 54, 0.8)';
            elementDiv.style.pointerEvents = 'auto';
            elementDiv.style.zIndex = '35'; // Выше портов (z-index 30)
            elementDiv.addEventListener('mousedown', (e) => {
                e.stopPropagation();
                e.preventDefault();
                if (confirm(`Удалить ${element.elementType === 'bridge' ? 'мост' : 'разделитель'}?`)) {
                    deleteConveyorElement(element.id);
                }
            });
        } else {
            elementDiv.style.border = 'none';
            elementDiv.style.boxShadow = 'none';
        }
        
        mapContainer.appendChild(elementDiv);
        
        // Для разделителя добавляем входной и выходные порты на основе направления входящего конвеера
        if (element.elementType === 'splitter') {
            // Если inputDirection не определен, пытаемся определить его из соединения
            let inputDirection = element.inputDirection;
            if (inputDirection === null || inputDirection === undefined) {
                // Находим соединение, которое содержит этот разделитель
                const connection = connections.find(c => 
                    c.pathElements && c.pathElements.includes(element.id)
                );
                if (connection && connection.pathPoints && connection.pathPoints.length > 1) {
                    // Находим точку перед разделителем в pathPoints
                    const splitterIndex = connection.pathElements ? connection.pathElements.indexOf(element.id) : -1;
                    if (splitterIndex >= 0 && connection.pathPoints.length > splitterIndex) {
                        // Берем направление от предыдущей точки к разделителю
                        const prevPoint = connection.pathPoints[splitterIndex];
                        const dx = element.x - prevPoint.x;
                        const dy = element.y - prevPoint.y;
                        if (dx !== 0 || dy !== 0) {
                            inputDirection = Math.atan2(dy, dx) * 180 / Math.PI;
                        }
                    } else if (connection.pathPoints.length > 1) {
                        // Fallback: берем направление от начала пути
                        const dx = element.x - connection.pathPoints[0].x;
                        const dy = element.y - connection.pathPoints[0].y;
                        if (dx !== 0 || dy !== 0) {
                            inputDirection = Math.atan2(dy, dx) * 180 / Math.PI;
                        }
                    }
                }
            }
            
            // Всегда создаем порты, даже если направление не определено
            if (inputDirection === null || inputDirection === undefined) {
                // Используем направление по умолчанию (сверху)
                inputDirection = -90;
            }
            
            // Нормализуем угол входящего конвеера (от -180 до 180)
            let flowAngle = inputDirection;
            while (flowAngle > 180) flowAngle -= 360;
            while (flowAngle < -180) flowAngle += 360;
            
            // flowSide — направление потока через разделитель (куда "смотрит" передняя часть)
            let flowSide = 'top';
            if (flowAngle >= -45 && flowAngle <= 45) {
                flowSide = 'right';
            } else if (flowAngle > 45 && flowAngle <= 135) {
                flowSide = 'bottom';
            } else if (flowAngle < -45 && flowAngle >= -135) {
                flowSide = 'top';
            } else {
                flowSide = 'left';
            }
            
            // Вход всегда с задней стороны (против направления потока)
            const oppositeSideMap = {
                top: 'bottom',
                bottom: 'top',
                left: 'right',
                right: 'left'
            };
            const inputSide = oppositeSideMap[flowSide];
            
            const sideAngles = {
                top: -90,
                right: 0,
                bottom: 90,
                left: 180
            };
            
            // Выходы: спереди + по бокам (задняя сторона только вход)
            let outputPortSides = [];
            if (flowSide === 'top') {
                outputPortSides = ['top', 'left', 'right'];
            } else if (flowSide === 'bottom') {
                outputPortSides = ['bottom', 'left', 'right'];
            } else if (flowSide === 'left') {
                outputPortSides = ['left', 'top', 'bottom'];
            } else {
                outputPortSides = ['right', 'top', 'bottom'];
            }
            
            const outputPorts = outputPortSides.map(side => ({
                angle: sideAngles[side],
                label: side
            }));
            
            // Создаем входной порт
            const inputPort = document.createElement('div');
            inputPort.className = 'conveyor-element-port input-port';
            inputPort.id = `${element.id}_input_port`;
            inputPort.setAttribute('data-element-id', element.id);
            inputPort.setAttribute('data-port-type', 'input');
            inputPort.setAttribute('data-port-index', '0');
            
            const inputAngleRad = (sideAngles[inputSide] * Math.PI) / 180;
            // Чуть увеличиваем расстояние от иконки, чтобы точки были лучше видны
            const portDistance = 24;
            const inputPortX = element.x + Math.cos(inputAngleRad) * portDistance;
            const inputPortY = element.y + Math.sin(inputAngleRad) * portDistance;
            
            inputPort.style.position = 'absolute';
            inputPort.style.left = `${inputPortX}px`;
            inputPort.style.top = `${inputPortY}px`;
            inputPort.style.width = '16px';
            inputPort.style.height = '16px';
            inputPort.style.borderRadius = '50%';
            inputPort.style.background = '#4CAF50';
            inputPort.style.border = '2px solid #2E7D32';
            inputPort.style.boxShadow = '0 0 6px rgba(76, 175, 80, 0.8)';
            inputPort.style.transform = 'translate(-50%, -50%)';
            inputPort.style.zIndex = '45';
            inputPort.style.pointerEvents = (!deleteMode && connectionMode) ? 'auto' : 'none';
            inputPort.style.cursor = (!deleteMode && connectionMode) ? 'pointer' : 'default';
            inputPort.title = 'Вход разделителя';
            
            mapContainer.appendChild(inputPort);
            
            // Создаем выходные порты
            outputPorts.forEach((port, index) => {
                const outputPort = document.createElement('div');
                outputPort.className = `conveyor-element-port output-port output-port-${index}`;
                outputPort.id = `${element.id}_output_port_${index}`;
                outputPort.setAttribute('data-element-id', element.id);
                outputPort.setAttribute('data-port-index', index);
                outputPort.setAttribute('data-port-type', 'output');
                
                const portAngleRad = (port.angle * Math.PI) / 180;
                const portX = element.x + Math.cos(portAngleRad) * portDistance;
                const portY = element.y + Math.sin(portAngleRad) * portDistance;
                
                outputPort.style.position = 'absolute';
                outputPort.style.left = `${portX}px`;
                outputPort.style.top = `${portY}px`;
                outputPort.style.width = '16px';
                outputPort.style.height = '16px';
                outputPort.style.borderRadius = '50%';
                outputPort.style.background = '#FF9800';
                outputPort.style.border = '2px solid #E65100';
                outputPort.style.boxShadow = '0 0 6px rgba(255, 152, 0, 0.8)';
                outputPort.style.transform = 'translate(-50%, -50%)';
                outputPort.style.zIndex = deleteMode ? '35' : '50'; // В режиме удаления ниже элемента
                outputPort.style.cursor = deleteMode ? 'default' : 'pointer';
                outputPort.style.pointerEvents = deleteMode ? 'none' : 'auto'; // В режиме удаления порты не кликабельны
                outputPort.title = `Выход разделителя #${index + 1}`;
                
                // Добавляем обработчик для начала рисования конвеера от порта разделителя
                if (!deleteMode) {
                    outputPort.addEventListener('mousedown', (e) => {
                        if (e.button === 0 && connectionMode) { // Левая кнопка мыши в режиме связей
                            e.stopPropagation();
                            startConnectionDrawFromSplitter(e, element, index);
                        }
                    });
                }
                
                mapContainer.appendChild(outputPort);
            });
        }
    });
}

function deleteConnection(connectionId) {
    connections = connections.filter(c => c.id !== connectionId);
    document.querySelectorAll(`[data-connection-id="${connectionId}"]`).forEach(el => el.remove());
    saveMapState();
    updateConnections();
}

function deleteConnectionSegment(connectionId, segmentIndex) {
    const connection = connections.find(c => c.id === connectionId);
    if (!connection) return;
    
    if (!Array.isArray(connection.pathPoints) || connection.pathPoints.length < 2) {
        deleteConnection(connectionId);
        return;
    }
    
    const segmentCount = connection.pathPoints.length - 1;
    if (segmentCount <= 1) {
        deleteConnection(connectionId);
        return;
    }
    
    if (!Array.isArray(connection.deletedSegments)) {
        connection.deletedSegments = [];
    }
    if (!connection.deletedSegments.includes(segmentIndex)) {
        connection.deletedSegments.push(segmentIndex);
    }
    
    // Если удалены все сегменты — удаляем всю связь
    if (connection.deletedSegments.length >= segmentCount) {
        deleteConnection(connectionId);
        return;
    }
    
    saveMapState();
    updateConnections();
}

// Удаление элемента конвеера (мост или разделитель)
function deleteConveyorElement(elementId) {
    if (!window.conveyorElements) return;
    
    const element = window.conveyorElements.find(e => e.id === elementId);
    if (!element) return;
    
    // Удаляем элемент из массива
    window.conveyorElements = window.conveyorElements.filter(e => e.id !== elementId);
    
    // Удаляем все соединения, связанные с этим элементом
    connections = connections.filter(conn => {
        // Удаляем соединения, которые содержат этот элемент в pathElements
        if (conn.pathElements && conn.pathElements.includes(elementId)) {
            return false;
        }
        // Удаляем соединения, созданные разделителем
        if (conn.splitterId === elementId) {
            return false;
        }
        return true;
    });
    
    // Удаляем элемент из pathElements всех соединений
    connections.forEach(conn => {
        if (conn.pathElements) {
            conn.pathElements = conn.pathElements.filter(id => id !== elementId);
        }
    });
    
    // Удаляем DOM элементы
    const mapContainer = document.getElementById('map-container');
    if (mapContainer) {
        mapContainer.querySelectorAll(`#${elementId}`).forEach(el => el.remove());
        mapContainer.querySelectorAll(`[id^="${elementId}_"]`).forEach(el => el.remove());
    }
    
    // Обновляем отображение
    updateConnections();
    saveMapState();
}

// Запуск симуляции
function startSimulation() {
    if (isSimulationRunning) return;
    
    isSimulationRunning = true;
    simulationInterval = setInterval(simulateStep, 1000);
    updateMonitoring();
}

function stopSimulation() {
    isSimulationRunning = false;
    if (simulationInterval) {
        clearInterval(simulationInterval);
        simulationInterval = null;
    }
    updateMonitoring();
}

// Один шаг симуляции
function simulateStep() {
    try {
    // Сначала обрабатываем выработку энергии электростанциями
    facilities.forEach(facility => {
        if ((facility.type === 'power' || facility.facility === 'coal_power_plant' || 
             facility.facility === 'nuclear_power_plant' || facility.facility === 'solar_power_plant') && 
            facility.powerOutput > 0) {
            // Электростанция вырабатывает энергию постоянно
            facility.currentPower = facility.powerOutput / 3600; // Выработка в секунду
            facility.isRunning = true;
            facility.isBlocked = false;
        }
    });
    
    // Сбрасываем питание всех структур (кроме электростанций)
    facilities.forEach(facility => {
        if (facility.type !== 'power' && facility.facility !== 'coal_power_plant' && 
            facility.facility !== 'nuclear_power_plant' && facility.facility !== 'solar_power_plant' &&
            facility.type !== 'substation' && facility.facility !== 'substation') {
            facility.hasPower = false;
            facility.currentPower = 0;
        }
    });
    
    // Обрабатываем энергетические связи
    powerConnections.forEach(powerConn => {
        const fromFacility = facilities.find(f => f.id === powerConn.from);
        const toFacility = facilities.find(f => f.id === powerConn.to);
        
        if (!fromFacility || !toFacility) return;
        
        // Определяем доступную мощность от источника
        let availablePower = 0;
        if (fromFacility.type === 'power' || fromFacility.facility === 'coal_power_plant' || 
            fromFacility.facility === 'nuclear_power_plant' || fromFacility.facility === 'solar_power_plant') {
            // Электростанция - выработка в секунду
            availablePower = fromFacility.powerOutput / 3600;
        } else if (fromFacility.type === 'substation' || fromFacility.facility === 'substation') {
            // Подстанция - передает доступную мощность
            availablePower = fromFacility.currentPower || 0;
        }
        
        if (availablePower <= 0) {
            powerConn.currentPower = 0;
            if (toFacility.type !== 'substation' && toFacility.facility !== 'substation') {
                toFacility.hasPower = false;
                toFacility.currentPower = 0;
            }
            return;
        }
        
        // Определяем требуемую мощность приемника
        let requiredPower = 0;
        if (toFacility.type === 'substation' || toFacility.facility === 'substation') {
            // Подстанция может принять до своей емкости
            const currentPowerInSubstation = (toFacility.currentPower || 0) * 3600;
            requiredPower = Math.min(powerConn.capacity / 3600, (toFacility.powerCapacity - currentPowerInSubstation) / 3600);
        } else {
            // Обычная структура требует свою мощность потребления
            requiredPower = toFacility.powerConsumption / 3600;
        }
        
        // Передаем мощность
        const transferPower = Math.min(requiredPower, availablePower); // В секунду
        powerConn.currentPower = transferPower * 3600; // В час для отображения
        
        if (toFacility.type === 'substation' || toFacility.facility === 'substation') {
            // Подстанция накапливает энергию
            toFacility.currentPower = (toFacility.currentPower || 0) + transferPower;
            const maxCapacity = toFacility.powerCapacity / 3600;
            toFacility.currentPower = Math.min(toFacility.currentPower, maxCapacity);
        } else {
            // Обычная структура получает питание
            toFacility.currentPower = transferPower * 3600;
            toFacility.hasPower = transferPower * 3600 >= toFacility.powerConsumption;
        }
        
        // Уменьшаем доступную мощность источника (для подстанций)
        if (fromFacility.type === 'substation' || fromFacility.facility === 'substation') {
            fromFacility.currentPower = Math.max(0, (fromFacility.currentPower || 0) - transferPower);
        }
        // Электростанции не уменьшают мощность, так как вырабатывают постоянно
    });
    
    // Автоматическая передача ресурсов от шахт на заводской центр (БЕЗ видимых связей)
    facilities.forEach(miningFacility => {
        if (miningFacility.type === 'mining' && miningFacility.product) {
            const hub = facilities.find(f => f.type === 'hub' || f.facility === 'factory_hub');
            if (!hub) return;
            
            // Проверяем наличие ресурсов в шахте
            const availableAmount = Math.floor((miningFacility.outputStorage && miningFacility.outputStorage[miningFacility.product]) || 0);
            if (availableAmount <= 0) return;
            
            // Проверяем возможность приема центром
            const currentHubAmount = Math.floor(Object.values(hub.storage || {}).reduce((sum, val) => sum + val, 0));
            if (currentHubAmount + 1 > hub.capacity) {
                // Центр переполнен - ресурсы остаются в шахте
                return;
            }
            
            // Передаем ресурсы медленно - 1 единица каждые 4 секунды (0.25 единиц/сек)
            const now = Date.now();
            const lastTransferTime = miningFacility.lastHubTransferTime || 0;
            const transferInterval = 8000; // 8 секунд между передачами (еще медленнее)
            
            if (now - lastTransferTime >= transferInterval) {
                // Передаем одну единицу
                const unitsToTransfer = 1;
                
                // Шахты передают ресурсы в центр БЕЗ видимой анимации
                
                // Обновляем время последней передачи
                miningFacility.lastHubTransferTime = now;
                
                // Передаем единицу ресурса
                if (miningFacility.outputStorage && miningFacility.outputStorage[miningFacility.product]) {
                    miningFacility.outputStorage[miningFacility.product] = Math.max(0, Math.floor(miningFacility.outputStorage[miningFacility.product]) - unitsToTransfer);
                }
                
                // Принимаем в центр
                if (!hub.storage) {
                    hub.storage = {};
                }
                hub.storage[miningFacility.product] = Math.floor(hub.storage[miningFacility.product] || 0) + unitsToTransfer;
            }
        }
    });
    
    // Обрабатываем ресурсные связи (только ручные связи, не от шахт)
    connections.forEach(connection => {
        try {
            const fromFacility = facilities.find(f => f.id === connection.from);
            const toFacility = facilities.find(f => f.id === connection.to);
            
            if (!fromFacility || !toFacility) {
                // Если структура не найдена, конвеер разорван - не передаем ресурсы
                connection.currentRate = 0;
                connection.isBlocked = true;
                return;
            }
            
            // Пропускаем связи от шахт (они обрабатываются выше)
            if (fromFacility.type === 'mining') {
                return;
            }
            
            // Связи, связанные с разделителем, обрабатываются в processSplitterElement.
            // Иначе ресурс дублируется и может "течь" по уже удаленным сегментам.
            if (isConnectionManagedBySplitter(connection)) {
                connection.currentRate = 0;
                return;
            }
            
            // Проверяем целостность пути конвеера
            const isPathIntact = isConnectionPathIntact(connection);
            
            // Инициализируем массив ресурсов на пути, если его нет
            if (!connection.resourcesOnPath) {
                connection.resourcesOnPath = [];
            }
            
            // Обрабатываем движение ресурсов по пути
            processResourcesOnPath(connection, isPathIntact);
            
            // Если путь разорван, не добавляем новые ресурсы
            if (!isPathIntact) {
                connection.currentRate = 0;
                connection.isBlocked = true;
                return;
            }
            
            // Разделители теперь элементы пути, а не структуры - обрабатываются отдельно
            
            let availableAmount = 0;
            
            // Определяем доступное количество ресурса у источника
            if (fromFacility.type === 'storage' || fromFacility.type === 'hub') {
                if (!fromFacility.storage) {
                    fromFacility.storage = {};
                }
                availableAmount = fromFacility.storage[connection.resource] || 0;
            } else {
                if (fromFacility.outputStorage && fromFacility.outputStorage[connection.resource]) {
                    availableAmount = fromFacility.outputStorage[connection.resource];
                }
            }
            
            // Если нет доступных ресурсов, не передаем и не показываем анимацию
            if (availableAmount <= 0) {
                return;
            }
            
            // Если конвеер заблокирован (переполнен), не добавляем новые ресурсы
            if (connection.isBlocked) {
                return;
            }
            
            // Простейшая модель: всегда можно принять ресурс, игнорируем capacity для потоков
            const baseRate = connection.rate || 100; // базовая скорость в единицах в час
            const unitsPerSecond = Math.max(0.25, baseRate / 3600); // минимум 0.25 ед/с (1 ед/4с)
            const availableUnits = Math.floor(availableAmount);
            
            const now = Date.now();
            const lastTransferTime = connection.lastTransferTime || 0;
            const transferInterval = (1 / unitsPerSecond) * 1000;
            
            if (availableUnits > 0 && (now - lastTransferTime >= transferInterval)) {
                const unitsToTransfer = 1;
                
                // Списываем у источника сразу (чтобы не было дублирования)
                if (fromFacility.type === 'storage' || fromFacility.type === 'hub') {
                    fromFacility.storage[connection.resource] = Math.max(0, Math.floor(fromFacility.storage[connection.resource] || 0) - unitsToTransfer);
                } else if (fromFacility.outputStorage && fromFacility.outputStorage[connection.resource]) {
                    fromFacility.outputStorage[connection.resource] = Math.max(0, Math.floor(fromFacility.outputStorage[connection.resource]) - unitsToTransfer);
                }
                
                // Добавляем ресурс в начало пути конвеера
                const resourceId = `resource_${Date.now()}_${Math.random()}`;
                connection.resourcesOnPath.push({
                    resource: connection.resource,
                    position: 0, // Позиция на пути (0 = начало)
                    id: resourceId
                });
                
                // Создаем анимацию для визуализации движения ресурса
                createResourceTransportAnimation(connection, 1, null, 0);
                
                connection.lastTransferTime = now;
            }
        } catch (e) {
            console.error('Ошибка при обработке ресурсной связи:', connection, e);
            connection.currentRate = 0;
            connection.isBlocked = true;
        }
    });
    
    // Обрабатываем разделители - распределяем ресурсы по выходным портам
    // Разделители теперь элементы пути, а не структуры
    if (window.conveyorElements) {
        window.conveyorElements.forEach(element => {
            if (element.elementType === 'splitter') {
                processSplitterElement(element);
            }
        });
    }
    
    // Автоматическое подключение хранилищ к центру (динамически при наличии ресурсов)
    // НО НЕ создаем автоматические связи от центра к заводам - пользователь должен создавать их вручную
    const hub = facilities.find(f => f.type === 'hub' || f.facility === 'factory_hub');
    if (hub) {
        // Автоматическое подключение хранилищ к центру (динамически при наличии ресурсов)
        facilities.forEach(storage => {
            if (storage.type === 'storage' && storage.storage) {
                Object.keys(storage.storage).forEach(resource => {
                    const amount = Math.floor(storage.storage[resource] || 0);
                    if (amount > 0) {
                        const existingConnection = connections.find(c => 
                            c.from === storage.id && c.to === hub.id && c.resource === resource
                        );
                        
                        if (!existingConnection) {
                            connections.push({
                                id: `conn_${Date.now()}_${Math.random()}`,
                                from: storage.id,
                                to: hub.id,
                                resource: resource,
                                rate: 100,
                                currentRate: 0,
                                isBlocked: false,
                                lastTransferTime: 0
                            });
                        }
                    }
                });
            }
        });
        
        updateConnections();
    }
    
    // Обрабатываем производство
    facilities.forEach(facility => {
        if (facility.type === 'storage' || facility.type === 'hub') {
            updateFacilityDisplay(facility);
            return;
        }
        
        // Проверяем наличие питания (кроме электростанций, подстанций, складов и центра)
        const isPowerPlant = facility.type === 'power' || facility.facility === 'coal_power_plant' || 
                             facility.facility === 'nuclear_power_plant' || facility.facility === 'solar_power_plant';
        const isSubstation = facility.type === 'substation' || facility.facility === 'substation';
        
        // Электростанции и подстанции работают без питания, склады тоже
        if (!isPowerPlant && !isSubstation && facility.type !== 'storage') {
            // Проверяем только если структура требует питания
            if (facility.powerConsumption > 0) {
                if (!facility.hasPower || (facility.currentPower || 0) < facility.powerConsumption) {
                    facility.isRunning = false;
                    facility.isBlocked = true;
                    updateFacilityDisplay(facility);
                    return;
                }
            }
        }
        
        if (facility.type === 'mining' && facility.product) {
            // Шахты производят ресурс с фиксированным временем добычи
            const currentOutput = Object.values(facility.outputStorage || {}).reduce((sum, val) => sum + val, 0);
            
            // Инициализируем прогресс если его нет
            if (facility.miningProgress === undefined || facility.miningProgress === null) {
                facility.miningProgress = 0;
            }
            
            if (facility.hasPower && currentOutput < facility.capacity) {
                // Обновляем прогресс добычи
                facility.miningProgress = (facility.miningProgress || 0) + 1 / (facility.miningTime || 5); // 1 секунда / время добычи
                
                if (facility.miningProgress >= 1.0) {
                    // Добыча завершена, добавляем 1 единицу ресурса
                    const unitsToAdd = 1; // всегда добавляем 1 единицу
                    
                    if (Math.floor(currentOutput) + unitsToAdd <= facility.capacity) {
                        if (!facility.outputStorage) {
                            facility.outputStorage = {};
                        }
                        facility.outputStorage[facility.product] = Math.floor(facility.outputStorage[facility.product] || 0) + unitsToAdd;
                        facility.miningProgress = 0; // Сбрасываем прогресс
                        facility.isRunning = true;
                        facility.isBlocked = false;
                    } else {
                        facility.isRunning = false;
                        facility.isBlocked = true;
                    }
                } else {
                    facility.isRunning = true;
                    facility.isBlocked = false;
                }
            } else {
                facility.isRunning = false;
                facility.isBlocked = !facility.hasPower || currentOutput >= facility.capacity;
                if (!facility.hasPower) {
                    facility.miningProgress = 0; // Сбрасываем прогресс только если нет питания
                }
            }
        } else if (facility.product && facility.inputs) {
            // Производственные структуры с прогрессом переработки (только если есть питание)
            const currentOutput = Object.values(facility.outputStorage || {}).reduce((sum, val) => sum + val, 0);
            
            // Инициализируем прогресс производства если его нет
            if (facility.productionProgress === undefined || facility.productionProgress === null) {
                facility.productionProgress = 0;
            }
            
            // Проверяем наличие всех входных ресурсов согласно рецепту (целые единицы)
            const recipe = getProductionRecipe(facility.facility);
            let hasAllInputs = false;
            
            if (recipe) {
                // Проверяем наличие всех ресурсов в нужном количестве
                hasAllInputs = Object.entries(recipe.inputs).every(([resource, requiredAmount]) => {
                    const available = Math.floor(facility.storage[resource] || 0);
                    return available >= requiredAmount;
                });
            } else {
                // Если рецепт не найден, проверяем наличие хотя бы 1 единицы каждого ресурса
                hasAllInputs = facility.inputs.every(input => 
                    Math.floor(facility.storage[input] || 0) >= 1
                );
            }
            
            if (hasAllInputs && facility.hasPower && currentOutput < facility.capacity) {
                // Обновляем прогресс производства (индивидуальная скорость для каждого завода)
                const productionTime = facility.productionTime || 10; // Время производства в секундах (индивидуальное)
                facility.productionProgress = (facility.productionProgress || 0) + 1 / productionTime; // 1 секунда / время производства
                
                if (facility.productionProgress >= 1.0) {
                    // Производство завершено, добавляем 1 единицу продукта
                    const unitsToAdd = 1; // всегда производим 1 единицу
                    
                    if (Math.floor(currentOutput) + unitsToAdd <= facility.capacity) {
                        facility.isRunning = true;
                        
                        // Потребляем входные ресурсы согласно рецепту (целые единицы)
                        // Рецепт хранится в facility.inputs как массив, но нужно знать количество каждого ресурса
                        // Для доменной печи: 1 железная руда + 4 угля + 3 известняка = 1 железо
                        const recipe = getProductionRecipe(facility.facility);
                        
                        if (recipe) {
                            // Проверяем наличие всех необходимых ресурсов в нужном количестве
                            let canProduce = true;
                            for (const [resource, requiredAmount] of Object.entries(recipe.inputs)) {
                                const available = Math.floor(facility.storage[resource] || 0);
                                if (available < requiredAmount) {
                                    canProduce = false;
                                    break;
                                }
                            }
                            
                            if (canProduce) {
                                // Потребляем ресурсы согласно рецепту
                                for (const [resource, requiredAmount] of Object.entries(recipe.inputs)) {
                                    facility.storage[resource] = Math.max(0, Math.floor(facility.storage[resource] || 0) - requiredAmount);
                                }
                                
                                if (!facility.outputStorage) {
                                    facility.outputStorage = {};
                                }
                                facility.outputStorage[facility.product] = Math.floor(facility.outputStorage[facility.product] || 0) + unitsToAdd;
                                facility.productionProgress = 0; // Сбрасываем прогресс
                                facility.isBlocked = false;
                            } else {
                                facility.isRunning = false;
                                facility.isBlocked = true;
                            }
                        } else {
                            // Если рецепт не найден, используем старую логику (потребляем по 1 единице каждого ресурса)
                            let canProduce = true;
                            facility.inputs.forEach(input => {
                                const available = Math.floor(facility.storage[input] || 0);
                                if (available < 1) {
                                    canProduce = false;
                                }
                            });
                            
                            if (canProduce) {
                                facility.inputs.forEach(input => {
                                    facility.storage[input] = Math.max(0, Math.floor(facility.storage[input] || 0) - 1);
                                });
                                
                                if (!facility.outputStorage) {
                                    facility.outputStorage = {};
                                }
                                facility.outputStorage[facility.product] = Math.floor(facility.outputStorage[facility.product] || 0) + unitsToAdd;
                                facility.productionProgress = 0;
                                facility.isBlocked = false;
                            } else {
                                facility.isRunning = false;
                                facility.isBlocked = true;
                            }
                        }
                    } else {
                        facility.isRunning = false;
                        facility.isBlocked = true;
                    }
                } else {
                    facility.isRunning = true;
                    facility.isBlocked = false;
                }
            } else {
                facility.isRunning = false;
                facility.isBlocked = !facility.hasPower || !hasAllInputs || currentOutput >= facility.capacity;
                if (!facility.hasPower || !hasAllInputs) {
                    facility.productionProgress = 0; // Сбрасываем прогресс если нет питания или ресурсов
                }
            }
        }
        
        updateFacilityDisplay(facility);
    });
    
    updateConnections();
    
    updateMonitoring();
    
    // Обновляем модальное окно если оно открыто
    const modal = document.getElementById('facility-details-modal');
    if (modal && modal.style.display !== 'none' && modal.style.display !== '') {
        const facilityId = modal.dataset.facilityId;
        if (facilityId) {
            const facility = facilities.find(f => f.id === facilityId);
            if (facility) {
                showFacilityDetailsModal(facility);
            }
        }
    }
    } catch (e) {
        // console.error('Критическая ошибка в simulateStep:', e);
    }
}

// Обновление отображения связи
function updateConnectionDisplay(connection) {
    const path = document.querySelector(`path[data-connection-id="${connection.id}"]`);
    if (!path) return;
    
    let strokeColor = '#667eea';
    if (connection.currentRate > 0) {
        strokeColor = '#28a745';
    } else if (connection.isBlocked) {
        strokeColor = '#dc3545';
    }
    
    path.setAttribute('stroke', strokeColor);
    path.setAttribute('stroke-dasharray', connection.currentRate > 0 ? '10,5' : 'none');
    
    const label = document.querySelector(`.connection-label-container[data-connection-id="${connection.id}"] .connection-label`);
    if (label) {
        label.textContent = `${getResourceName(connection.resource)}: ${connection.currentRate > 0 ? connection.currentRate.toFixed(1) : connection.rate}/ч`;
    }
}

// Дебаунсинг для updateFacilityDisplay
let facilityDisplayUpdateTimeouts = new Map();

// Обновление отображения структуры
function updateFacilityDisplay(facility) {
    // Дебаунсинг для уменьшения частоты обновлений
    if (facilityDisplayUpdateTimeouts.has(facility.id)) {
        clearTimeout(facilityDisplayUpdateTimeouts.get(facility.id));
    }
    
    facilityDisplayUpdateTimeouts.set(facility.id, setTimeout(() => {
        updateFacilityDisplayImmediate(facility);
        facilityDisplayUpdateTimeouts.delete(facility.id);
    }, 50)); // Обновляем максимум раз в 50мс
}

function updateFacilityDisplayImmediate(facility) {
    const facilityElement = document.getElementById(facility.id);
    if (!facilityElement) return;
    
    const capacityBar = document.getElementById(`${facility.id}_capacity`);
    if (capacityBar) {
        let currentAmount = 0;
        let totalCapacity = facility.capacity;
        
        if (facility.type === 'storage' || facility.type === 'hub') {
            currentAmount = Object.values(facility.storage || {}).reduce((sum, val) => sum + val, 0);
        } else {
            // Для производственных структур показываем заполненность выходного склада
            currentAmount = Object.values(facility.outputStorage || {}).reduce((sum, val) => sum + val, 0);
        }
        
        const percentage = (currentAmount / totalCapacity) * 100;
        capacityBar.textContent = `${Math.floor(currentAmount)} / ${totalCapacity}`;
        
        if (facility.isBlocked) {
            facilityElement.style.opacity = '0.5';
        } else {
            facilityElement.style.opacity = '1';
        }
    }
}

// Показать информацию о структуре
// Показать детальное модальное окно структуры
function showFacilityDetailsModal(facility) {
    const modal = document.getElementById('facility-details-modal');
    const content = document.getElementById('facility-details-content');
    
    if (!modal || !content) return;
    
    modal.dataset.facilityId = facility.id; // Сохраняем ID для обновления
    
    let html = `<h2>${facility.icon} ${facility.name}</h2>`;
    
    if (facility.type === 'mining') {
        // Визуализация добывающей структуры
        html += `
            <div class="facility-visualization">
                <div class="visual-section input-section">
                    <h3>📥 Добыча</h3>
                    <div class="resource-flow">
                        <div class="resource-icon-large">${getResourceIcon(facility.product)}</div>
                        <div class="flow-arrow">→</div>
                        <div class="progress-bar-container">
                            <div class="progress-bar" style="width: ${(facility.miningProgress || 0) * 100}%"></div>
                            <span class="progress-text">${Math.round((facility.miningProgress || 0) * 100)}%</span>
                        </div>
                    </div>
                    <div class="resource-info">
                        <p><strong>Продукт:</strong> ${getResourceName(facility.product)}</p>
                        <p><strong>Скорость:</strong> ${facility.productionRate} ед/ч</p>
                        <p><strong>Время добычи:</strong> ${(facility.miningTime || 5).toFixed(1)} сек</p>
                    </div>
                </div>
                
                <div class="visual-section output-section">
                    <h3>📤 Накоплено</h3>
                    <div class="storage-visual">
                        ${Object.entries(facility.outputStorage || {}).map(([resource, quantity]) => `
                            <div class="storage-item-visual">
                                <span class="resource-icon">${getResourceIcon(resource)}</span>
                                <span>${getResourceName(resource)}: ${Math.floor(quantity)}</span>
                                <button onclick="clearResource('${facility.id}', '${resource}', true)" class="btn-clear-small">×</button>
                            </div>
                        `).join('') || '<div class="empty-storage">Нет продукции</div>'}
                        <div class="capacity-info">Заполнено: ${Math.floor(Object.values(facility.outputStorage || {}).reduce((sum, val) => sum + val, 0))} / ${facility.capacity}</div>
                    </div>
                </div>
            </div>
        `;
    } else if (facility.type === 'production' || facility.type === 'chemical' || facility.type === 'bio') {
        // Визуализация производственной структуры
        html += `
            <div class="facility-visualization">
                <div class="visual-section input-section">
                    <h3>📥 Входные ресурсы</h3>
                    <div class="resources-flow">
                        ${(facility.inputs || []).map(input => `
                            <div class="resource-flow-item">
                                <div class="resource-icon-large">${getResourceIcon(input)}</div>
                                <div class="resource-amount">${Math.floor(facility.storage[input] || 0)}</div>
                                <button onclick="clearResource('${facility.id}', '${input}')" class="btn-clear-small">×</button>
                            </div>
                        `).join('')}
                    </div>
                    <div class="capacity-info">Вход: ${Math.floor(Object.values(facility.storage || {}).reduce((sum, val) => sum + val, 0))} / ${facility.capacity}</div>
                </div>
                
                <div class="visual-section process-section">
                    <h3>⚙️ Процесс переработки</h3>
                    <div class="process-visual">
                        <div class="process-icon">${facility.icon}</div>
                        <div class="process-info">
                            <p><strong>Производит:</strong> ${getResourceName(facility.product)}</p>
                            <p><strong>Скорость:</strong> ${facility.productionRate} ед/ч</p>
                            <p><strong>Время производства:</strong> ${(facility.productionTime || 10).toFixed(1)} сек</p>
                            ${facility.powerConsumption > 0 ? `<p><strong>Энергия:</strong> ${facility.powerConsumption} кВт <span class="status ${facility.hasPower ? 'running' : 'stopped'}">${facility.hasPower ? '✓' : '✗'}</span></p>` : ''}
                            <p><strong>Статус:</strong> <span class="status ${facility.isRunning ? 'running' : 'stopped'}">${facility.isRunning ? 'Работает' : 'Остановлен'}</span></p>
                        </div>
                    </div>
                    <div class="resource-flow" style="margin-top: 20px;">
                        <div class="resource-icon-large">${getResourceIcon(facility.product)}</div>
                        <div class="flow-arrow">→</div>
                        <div class="progress-bar-container">
                            <div class="progress-bar" style="width: ${(facility.productionProgress || 0) * 100}%"></div>
                            <span class="progress-text">${Math.round((facility.productionProgress || 0) * 100)}%</span>
                        </div>
                    </div>
                </div>
                
                <div class="visual-section output-section">
                    <h3>📤 Готовая продукция</h3>
                    <div class="storage-visual">
                        ${Object.entries(facility.outputStorage || {}).map(([resource, quantity]) => `
                            <div class="storage-item-visual">
                                <span class="resource-icon">${getResourceIcon(resource)}</span>
                                <span>${getResourceName(resource)}: ${Math.floor(quantity)}</span>
                                <button onclick="clearResource('${facility.id}', '${resource}', true)" class="btn-clear-small">×</button>
                            </div>
                        `).join('') || '<div class="empty-storage">Нет продукции</div>'}
                        <div class="capacity-info">Выход: ${Math.floor(Object.values(facility.outputStorage || {}).reduce((sum, val) => sum + val, 0))} / ${facility.capacity}</div>
                    </div>
                </div>
            </div>
        `;
    } else if (facility.type === 'storage' || facility.type === 'hub') {
        const facilityTypeName = facility.type === 'hub' ? 'Заводской центр' : 'Склад';
        html += `
            <div class="facility-visualization">
                <div class="visual-section storage-section">
                    <h3>📦 Содержимое ${facilityTypeName.toLowerCase()}</h3>
                    <div class="storage-visual">
                        ${Object.entries(facility.storage || {}).map(([resource, quantity]) => `
                            <div class="storage-item-visual">
                                <span class="resource-icon">${getResourceIcon(resource)}</span>
                                <span>${getResourceName(resource)}: ${Math.floor(quantity)}</span>
                                <button onclick="clearResource('${facility.id}', '${resource}')" class="btn-clear-small">×</button>
                            </div>
                        `).join('') || '<div class="empty-storage">Нет ресурсов</div>'}
                        <div class="capacity-info">Заполнено: ${Math.floor(Object.values(facility.storage || {}).reduce((sum, val) => sum + val, 0))} / ${facility.capacity}</div>
                    </div>
                    ${facility.type === 'hub' ? `
                        <div class="hub-info" style="margin-top: 15px; padding: 10px; background: rgba(156, 39, 176, 0.1); border-radius: 5px;">
                            <p style="font-size: 0.9em; color: #666; margin: 0;">
                                <strong>Информация:</strong> Шахты автоматически передают ресурсы на центр без видимых связей. 
                                Создавайте связи от центра к заводам вручную в режиме связей.
                            </p>
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
    } else if (facility.type === 'power' || facility.facility === 'coal_power_plant' || 
               facility.facility === 'nuclear_power_plant' || facility.facility === 'solar_power_plant') {
        html += `
            <div class="facility-visualization">
                <div class="visual-section power-section">
                    <h3>⚡ Электростанция</h3>
                    <div class="power-visual">
                        <div class="process-icon">${facility.icon}</div>
                        <div class="power-info">
                            <p><strong>Выработка:</strong> ${facility.powerOutput} кВт</p>
                            <p><strong>Текущая:</strong> ${(facility.currentPower * 3600).toFixed(0)} кВт</p>
                            <p><strong>Статус:</strong> <span class="status ${facility.isRunning ? 'running' : 'stopped'}">${facility.isRunning ? 'Работает' : 'Остановлена'}</span></p>
                        </div>
                    </div>
                </div>
            </div>
        `;
    } else if (facility.type === 'substation' || facility.facility === 'substation') {
        html += `
            <div class="facility-visualization">
                <div class="visual-section power-section">
                    <h3>🔌 Подстанция</h3>
                    <div class="power-visual">
                        <div class="process-icon">${facility.icon}</div>
                        <div class="power-info">
                            <p><strong>Емкость:</strong> ${facility.powerCapacity} кВт</p>
                            <p><strong>Текущая мощность:</strong> ${(facility.currentPower * 3600).toFixed(0)} кВт</p>
                            <p><strong>Статус:</strong> <span class="status running">Работает</span></p>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }
    
    content.innerHTML = html;
    modal.style.display = 'flex';
}

function closeFacilityDetailsModal() {
    document.getElementById('facility-details-modal').style.display = 'none';
}

// Обновление панели мониторинга
function updateMonitoring() {
    const panel = document.getElementById('monitoring-panel');
    panel.innerHTML = '';
    
    facilities.forEach(facility => {
        const card = document.createElement('div');
        card.className = 'monitoring-card';
        
        let status = 'stopped';
        let statusText = 'Остановлен';
        if (facility.isBlocked) {
            status = 'blocked';
            statusText = 'Заблокирован';
        } else if (facility.isRunning) {
            status = 'running';
            statusText = 'Работает';
        }
        
        let content = '';
        if (facility.type === 'storage') {
            const currentAmount = Object.values(facility.storage).reduce((sum, val) => sum + val, 0);
            const percentage = (currentAmount / facility.capacity) * 100;
            content = `
                <h4>${facility.icon} ${facility.name} <span class="status ${status}">${statusText}</span></h4>
                <div class="info-row">
                    <span class="info-label">Заполненность:</span>
                    <span class="info-value">${Math.floor(currentAmount)} / ${facility.capacity} (${Math.floor(percentage)}%)</span>
                </div>
            `;
        } else {
            const outputAmount = Object.values(facility.outputStorage || {}).reduce((sum, val) => sum + val, 0);
            content = `
                <h4>${facility.icon} ${facility.name} <span class="status ${status}">${statusText}</span></h4>
                <div class="info-row">
                    <span class="info-label">Производит:</span>
                    <span class="info-value">${getResourceName(facility.product)}</span>
                </div>
                <div class="info-row">
                    <span class="info-label">Скорость:</span>
                    <span class="info-value">${facility.productionRate} ед/ч</span>
                </div>
                <div class="info-row">
                    <span class="info-label">Накоплено:</span>
                    <span class="info-value">${Math.floor(outputAmount)} / ${facility.capacity}</span>
                </div>
            `;
        }
        
        card.innerHTML = content;
        panel.appendChild(card);
    });
}

// Получение названия ресурса
// Получение иконки ресурса по ID
function getResourceIcon(resourceId) {
    const resourceIcons = {
        // Руда и минералы
        'iron_ore': '⛏️',
        'coal': '🪨',
        'bauxite': '🗿',
        'limestone': '🪨',
        
        // Металлы
        'iron': '🔩',
        'steel': '⚙️',
        'aluminum': '🔧',
        
        // Химические вещества
        'ammonia': '🧪',
        'sulfuric_acid': '⚗️',
        'alumina': '🧪',
        'nitrogen': '💨',
        'hydrogen': '💨',
        'oxygen': '💨',
        'water': '💧',
        'sulfur': '💛',
        'cryolite': '🧪',
        'catalyst': '⚗️',
        
        // Биохимия
        'bio_ethanol': '🍺',
        'bioplastic': '🔄',
        'sugar': '🍬',
        'yeast': '🫧',
        'corn_starch': '🌽',
        'glycerol': '🧪',
        'additives': '🧪',
        
        // Другие
        'scrap_iron': '♻️',
        'coke': '🔥',
        'natural_gas': '💨',
        'electricity': '⚡'
    };
    
    return resourceIcons[resourceId] || '📦';
}

// Рецепты производства (единицы ресурсов)
function getProductionRecipe(facilityType) {
    const recipes = {
        'blast_furnace': {
            inputs: {
                'iron_ore': 1,
                'coal': 4,
                'limestone': 3
            },
            output: 'iron',
            outputAmount: 1
        },
        'steel_plant': {
            inputs: {
                'iron': 1,
                'coal': 2
            },
            output: 'steel',
            outputAmount: 1
        },
        'aluminum_plant': {
            inputs: {
                'alumina': 1,
                'cryolite': 1
            },
            output: 'aluminum',
            outputAmount: 1
        },
        'ammonia_plant': {
            inputs: {
                'nitrogen': 1,
                'hydrogen': 3
            },
            output: 'ammonia',
            outputAmount: 1
        },
        'sulfuric_acid_plant': {
            inputs: {
                'sulfur': 1,
                'oxygen': 2,
                'water': 1
            },
            output: 'sulfuric_acid',
            outputAmount: 1
        },
        'alumina_plant': {
            inputs: {
                'bauxite': 2,
                'sulfuric_acid': 1
            },
            output: 'alumina',
            outputAmount: 1
        },
        'hydrogen_plant': {
            inputs: {
                'water': 2
            },
            output: 'hydrogen',
            outputAmount: 1
        },
        'oxygen_plant': {
            inputs: {
                'water': 2
            },
            output: 'oxygen',
            outputAmount: 1
        },
        'ethanol_plant': {
            inputs: {
                'sugar': 2,
                'yeast': 1,
                'water': 3
            },
            output: 'bio_ethanol',
            outputAmount: 1
        },
        'bioplastic_plant': {
            inputs: {
                'corn_starch': 2,
                'glycerol': 1
            },
            output: 'bioplastic',
            outputAmount: 1
        }
    };
    
    return recipes[facilityType] || null;
}

function getResourceName(resourceId) {
    const names = {
        'iron_ore': 'Железная руда',
        'coal': 'Уголь',
        'limestone': 'Известняк',
        'bauxite': 'Бокситы',
        'iron': 'Железо',
        'steel': 'Сталь',
        'aluminum': 'Алюминий',
        'alumina': 'Глинозем',
        'ammonia': 'Аммиак',
        'sulfuric_acid': 'Серная кислота',
        'bio_ethanol': 'Биоэтанол',
        'bioplastic': 'Биопластик',
        'nitrogen': 'Азот',
        'hydrogen': 'Водород',
        'sulfur': 'Сера',
        'oxygen': 'Кислород',
        'water': 'Вода',
        'sugar': 'Сахар',
        'yeast': 'Дрожжи',
        'corn_starch': 'Кукурузный крахмал',
        'glycerol': 'Глицерин',
        'cryolite': 'Криолит',
        'electricity': 'Электричество'
    };
    return names[resourceId] || resourceId;
}

function resetMap() {
    if (confirm('Вы уверены, что хотите сбросить карту? Все структуры и связи будут удалены.')) {
        try {
            // Останавливаем симуляцию
            if (isSimulationRunning) {
                stopSimulation();
            }
            
            // Очищаем массивы
            facilities = [];
            connections = [];
            powerConnections = [];
            window.conveyorElements = [];
            facilityCounter = 0;
            connectionMode = false;
            powerMode = false;
            selectedFacility = null;
            connectionSource = null;
            powerSource = null;
            draggedFacility = null;
            dragOffset = { x: 0, y: 0 };
            
            // Очищаем DOM - удаляем только структуры, сохраняем ресурсные точки
            const mapContainer = document.getElementById('map-container');
            if (mapContainer) {
                // Удаляем только структуры, не ресурсные точки
                const facilitiesToRemove = mapContainer.querySelectorAll('.facility');
                facilitiesToRemove.forEach(f => f.remove());
            }
            clearConveyorElementsFromDom();
            
            // Удаляем все SVG элементы связей
            document.querySelectorAll('.connections-svg').forEach(svg => {
                try {
                    svg.remove();
                } catch (e) {
                    console.warn('Ошибка при удалении SVG:', e);
                }
            });
            document.querySelectorAll('.connection-label-container').forEach(cont => {
                try {
                    cont.remove();
                } catch (e) {
                    console.warn('Ошибка при удалении label:', e);
                }
            });
            
            // Очищаем SVG контейнеры
            const resourceSvg = document.getElementById('resource-connections');
            if (resourceSvg) {
                resourceSvg.innerHTML = '';
            }
            const powerSvg = document.getElementById('power-connections');
            if (powerSvg) {
                powerSvg.innerHTML = '';
            }
            
            // Закрываем модальные окна
            const modals = ['connection-modal', 'facility-details-modal'];
            modals.forEach(modalId => {
                const modal = document.getElementById(modalId);
                if (modal) {
                    modal.style.display = 'none';
                }
            });
            
            // Очищаем контекстное меню
            if (contextMenu) {
                try {
                    contextMenu.remove();
                } catch (e) {
                    console.warn('Ошибка при удалении контекстного меню:', e);
                }
                contextMenu = null;
            }
            
            // Сбрасываем кнопки режимов
            const connectionModeBtn = document.getElementById('connection-mode-btn');
            const powerModeBtn = document.getElementById('power-mode-btn');
            if (connectionModeBtn) {
                connectionModeBtn.classList.remove('active');
                connectionModeBtn.textContent = '🔗 Режим связей';
            }
            if (powerModeBtn) {
                powerModeBtn.classList.remove('active');
                powerModeBtn.textContent = '⚡ Режим электропитания';
            }
            
            // Сохраняем состояние (пустое)
            saveMapState();
            
            // Обновляем отображение
            updateMonitoring();
            updateConnections();
            
            console.log('Карта сброшена');
        } catch (error) {
            console.error('Ошибка при сбросе карты:', error);
            alert('Ошибка при сбросе карты: ' + error.message);
        }
    }
}

// Полный сброс карты к изначальному состоянию
function fullResetMap() {
    if (confirm('Вы уверены, что хотите выполнить полный сброс карты? Все данные будут удалены без возможности восстановления.')) {
        try {
            // Останавливаем симуляцию если она запущена
            if (isSimulationRunning) {
                stopSimulation();
            }
            
            // Очищаем все массивы
            facilities.length = 0;
            connections.length = 0;
            powerConnections.length = 0;
            window.conveyorElements = [];
            facilityCounter = 0;
            connectionMode = false;
            powerMode = false;
            selectedFacility = null;
            connectionSource = null;
            powerSource = null;
            draggedFacility = null;
            dragOffset = { x: 0, y: 0 };
            isSimulationRunning = false;
            simulationInterval = null;
            
            // Очищаем DOM - удаляем только структуры, сохраняем ресурсные точки и SVG контейнеры
            const mapContainer = document.getElementById('map-container');
            if (mapContainer) {
                // Удаляем только структуры, не ресурсные точки
                const facilitiesToRemove = mapContainer.querySelectorAll('.facility');
                facilitiesToRemove.forEach(f => {
                    try {
                        f.remove();
                    } catch (e) {
                        console.warn('Ошибка при удалении структуры:', e);
                    }
                });
            }
            clearConveyorElementsFromDom();
            
            // Удаляем все SVG элементы связей
            document.querySelectorAll('.connections-svg').forEach(svg => {
                try {
                    svg.remove();
                } catch (e) {
                    console.warn('Ошибка при удалении SVG:', e);
                }
            });
            document.querySelectorAll('.connection-label-container').forEach(cont => {
                try {
                    cont.remove();
                } catch (e) {
                    console.warn('Ошибка при удалении label:', e);
                }
            });
            
            // Удаляем все SVG элементы ресурсов и энергии
            const resourceSvg = document.getElementById('resource-connections');
            if (resourceSvg) {
                resourceSvg.innerHTML = '';
            }
            const powerSvg = document.getElementById('power-connections');
            if (powerSvg) {
                powerSvg.innerHTML = '';
            }
            
            // Закрываем все модальные окна
            const connectionModal = document.getElementById('connection-modal');
            if (connectionModal) {
                connectionModal.style.display = 'none';
            }
            
            const facilityDetailsModal = document.getElementById('facility-details-modal');
            if (facilityDetailsModal) {
                facilityDetailsModal.style.display = 'none';
            }
            
            // Очищаем контекстное меню
            if (contextMenu) {
                try {
                    contextMenu.remove();
                } catch (e) {
                    console.warn('Ошибка при удалении контекстного меню:', e);
                }
                contextMenu = null;
            }
            
            // Очищаем ВСЕ данные из localStorage связанные с картой
            try {
                localStorage.removeItem('production_map_state');
                // Удаляем все ключи, которые могут содержать данные карты
                const keysToRemove = [];
                for (let i = 0; i < localStorage.length; i++) {
                    const key = localStorage.key(i);
                    if (key && (key.includes('production') || key.includes('map') || key.includes('facility'))) {
                        keysToRemove.push(key);
                    }
                }
                keysToRemove.forEach(key => localStorage.removeItem(key));
                console.log('Все данные карты удалены из localStorage');
            } catch (e) {
                console.error('Ошибка при очистке localStorage:', e);
            }
            
            // Сбрасываем кнопки режимов
            const connectionModeBtn = document.getElementById('connection-mode-btn');
            const powerModeBtn = document.getElementById('power-mode-btn');
            if (connectionModeBtn) {
                connectionModeBtn.classList.remove('active');
                connectionModeBtn.textContent = '🔗 Режим связей';
            }
            if (powerModeBtn) {
                powerModeBtn.classList.remove('active');
                powerModeBtn.textContent = '⚡ Режим электропитания';
            }
            
            // Воссоздаем ресурсные точки если их нет
            const existingPoints = document.querySelectorAll('.resource-point');
            if (existingPoints.length === 0) {
                createResourcePoints();
            }
            
            // Обновляем отображение
            updateMonitoring();
            updateConnections();
            
            console.log('Карта полностью очищена. Состояние:', {
                facilities: facilities.length,
                connections: connections.length,
                powerConnections: powerConnections.length,
                facilityCounter: facilityCounter
            });
            
            alert('Карта полностью сброшена к изначальному состоянию. Все данные удалены.');
        } catch (error) {
            console.error('Ошибка при полном сбросе карты:', error);
            alert('Произошла ошибка при сбросе карты: ' + error.message);
        }
    }
}

function scaleMapGeometry(scaleX, scaleY) {
    if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY)) return;
    if (scaleX <= 0 || scaleY <= 0) return;
    
    connections = connections.map(conn => {
        if (Array.isArray(conn.pathPoints)) {
            conn.pathPoints = conn.pathPoints.map(p => ({
                x: p.x * scaleX,
                y: p.y * scaleY
            }));
        }
        return conn;
    });
    
    if (Array.isArray(window.conveyorElements)) {
        window.conveyorElements = window.conveyorElements.map(el => ({
            ...el,
            x: el.x * scaleX,
            y: el.y * scaleY
        }));
    }
}

function handleMapResize() {
    if (mapResizeTimeout) {
        clearTimeout(mapResizeTimeout);
    }
    
    mapResizeTimeout = setTimeout(() => {
        const mapContainer = document.getElementById('map-container');
        if (!mapContainer) return;
        if (!lastSavedMapWidth || !lastSavedMapHeight) return;
        
        const rect = mapContainer.getBoundingClientRect();
        const newWidth = rect.width;
        const newHeight = rect.height;
        
        if (!newWidth || !newHeight) return;
        
        // Игнорируем микроскопические изменения размеров из-за субпиксельной вёрстки
        const widthDiff = Math.abs(newWidth - lastSavedMapWidth);
        const heightDiff = Math.abs(newHeight - lastSavedMapHeight);
        if (widthDiff < 1 && heightDiff < 1) return;
        
        // При live-resize/zoom не масштабируем сохранённые точки повторно:
        // это приводит к накоплению и визуальному "растягиванию" путей.
        lastSavedMapWidth = newWidth;
        lastSavedMapHeight = newHeight;
        
        updateConnections();
    }, 150);
}

function saveMapState() {
    const mapContainer = document.getElementById('map-container');
    let mapWidth = null;
    let mapHeight = null;
    if (mapContainer) {
        const rect = mapContainer.getBoundingClientRect();
        mapWidth = rect.width;
        mapHeight = rect.height;
        lastSavedMapWidth = mapWidth;
        lastSavedMapHeight = mapHeight;
    }
    
    const state = {
        facilities: facilities,
        connections: connections,
        powerConnections: powerConnections,
        facilityCounter: facilityCounter,
        conveyorElements: window.conveyorElements || [],
        mapWidth: mapWidth,
        mapHeight: mapHeight
    };
    localStorage.setItem('production_map_state', JSON.stringify(state));
}

function loadMapState() {
    const saved = localStorage.getItem('production_map_state');
    if (saved) {
        try {
            const state = JSON.parse(saved);
            
            facilities = state.facilities || [];
            connections = state.connections || [];
            powerConnections = state.powerConnections || [];
            facilityCounter = state.facilityCounter || 0;
            lastSavedMapWidth = state.mapWidth || null;
            lastSavedMapHeight = state.mapHeight || null;
            
            // Масштабируем сохранённые пути и элементы конвеера под текущий размер карты,
            // если при сохранении размеры отличались
            const mapContainer = document.getElementById('map-container');
            if (mapContainer && state.mapWidth && state.mapHeight) {
                const rect = mapContainer.getBoundingClientRect();
                const scaleX = rect.width / state.mapWidth;
                const scaleY = rect.height / state.mapHeight;
                
                if (scaleX !== 1 || scaleY !== 1) {
                    if (Array.isArray(state.conveyorElements)) {
                        window.conveyorElements = state.conveyorElements;
                    }
                    scaleMapGeometry(scaleX, scaleY);
                } else if (Array.isArray(state.conveyorElements)) {
                    window.conveyorElements = state.conveyorElements;
                }
            } else if (Array.isArray(state.conveyorElements)) {
                // Старые сохранения без размеров карты — просто восстанавливаем элементы как есть
                window.conveyorElements = state.conveyorElements;
            } else {
                window.conveyorElements = [];
            }
            sanitizeConveyorElements();
            
            // Проверяем валидность данных перед загрузкой
            if (Array.isArray(facilities) && Array.isArray(connections) && Array.isArray(powerConnections)) {
                facilities.forEach(facility => {
                    renderFacility(facility);
                });
                
                updateConnections();
                updateMonitoring();
                
                // Фиксируем актуальные размеры карты после полной загрузки
                if (mapContainer) {
                    const currentRect = mapContainer.getBoundingClientRect();
                    lastSavedMapWidth = currentRect.width;
                    lastSavedMapHeight = currentRect.height;
                }
            } else {
                console.warn('Некорректные данные в сохраненном состоянии, очищаем...');
                localStorage.removeItem('production_map_state');
                facilities = [];
                connections = [];
                powerConnections = [];
                window.conveyorElements = [];
                facilityCounter = 0;
            }
        } catch (e) {
            console.error('Ошибка загрузки состояния:', e);
            // Если ошибка при загрузке, очищаем поврежденные данные
            localStorage.removeItem('production_map_state');
            facilities = [];
            connections = [];
            powerConnections = [];
            window.conveyorElements = [];
            facilityCounter = 0;
        }
    }
}

// Функция для полной очистки всех данных карты (вызывается из консоли или кнопки)
function clearAllMapData() {
    // Останавливаем симуляцию
    if (isSimulationRunning) {
        stopSimulation();
    }
    
    // Очищаем все переменные
    facilities = [];
    connections = [];
    powerConnections = [];
    facilityCounter = 0;
    connectionMode = false;
    powerMode = false;
    selectedFacility = null;
    connectionSource = null;
    powerSource = null;
    draggedFacility = null;
    dragOffset = { x: 0, y: 0 };
    isSimulationRunning = false;
    simulationInterval = null;
    contextMenu = null;
    
    // Очищаем DOM
    const mapContainer = document.getElementById('map-container');
    if (mapContainer) {
        mapContainer.innerHTML = '';
    }
    
    // Удаляем все SVG
    document.querySelectorAll('.connections-svg').forEach(svg => svg.remove());
    document.querySelectorAll('.connection-label-container').forEach(cont => cont.remove());
    
    const resourceSvg = document.getElementById('resource-connections');
    if (resourceSvg) {
        resourceSvg.innerHTML = '';
    }
    const powerSvg = document.getElementById('power-connections');
    if (powerSvg) {
        powerSvg.innerHTML = '';
    }
    
    // Закрываем модальные окна
    const modals = ['connection-modal', 'facility-details-modal'];
    modals.forEach(modalId => {
        const modal = document.getElementById(modalId);
        if (modal) {
            modal.style.display = 'none';
        }
    });
    
    // Очищаем localStorage полностью
    try {
        const keysToRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && (key.includes('production') || key.includes('map') || key.includes('facility'))) {
                keysToRemove.push(key);
            }
        }
        keysToRemove.forEach(key => {
            localStorage.removeItem(key);
            console.log('Удален ключ из localStorage:', key);
        });
    } catch (e) {
        console.error('Ошибка при очистке localStorage:', e);
    }
    
    // Сбрасываем кнопки
    const connectionModeBtn = document.getElementById('connection-mode-btn');
    const powerModeBtn = document.getElementById('power-mode-btn');
    if (connectionModeBtn) {
        connectionModeBtn.classList.remove('active');
        connectionModeBtn.textContent = '🔗 Режим связей';
    }
    if (powerModeBtn) {
        powerModeBtn.classList.remove('active');
        powerModeBtn.textContent = '⚡ Режим электропитания';
    }
    
    // Обновляем отображение
    updateMonitoring();
    updateConnections();
    
    console.log('Все данные карты полностью очищены');
    return true;
}

// Создание ресурсных точек на карте
function createResourcePoints() {
    const mapContainer = document.getElementById('map-container');
    if (!mapContainer) return;
    
    // Определяем точки для разных ресурсов
    const resourcePoints = [
        { type: 'iron-ore', x: 5, y: 20, name: 'Железный рудник' },
        { type: 'iron-ore', x: 5, y: 50, name: 'Железный рудник' },
        { type: 'iron-ore', x: 5, y: 80, name: 'Железный рудник' },
        { type: 'coal', x: 95, y: 20, name: 'Угольная шахта' },
        { type: 'coal', x: 95, y: 50, name: 'Угольная шахта' },
        { type: 'coal', x: 95, y: 80, name: 'Угольная шахта' },
        { type: 'water', x: 20, y: 5, name: 'Водоем' },
        { type: 'water', x: 50, y: 5, name: 'Водоем' },
        { type: 'water', x: 80, y: 5, name: 'Водоем' },
        { type: 'sulfur', x: 20, y: 95, name: 'Серное месторождение' },
        { type: 'sulfur', x: 50, y: 95, name: 'Серное месторождение' },
        { type: 'nitrogen', x: 80, y: 95, name: 'Азотное месторождение' }
    ];
    
    resourcePoints.forEach(point => {
        const pointElement = document.createElement('div');
        pointElement.className = `resource-point ${point.type}`;
        pointElement.style.left = `${point.x}%`;
        pointElement.style.top = `${point.y}%`;
        pointElement.style.transform = 'translate(-50%, -50%)';
        pointElement.setAttribute('data-resource-type', point.type);
        pointElement.setAttribute('title', point.name);
        mapContainer.appendChild(pointElement);
    });
    
    console.log(`Создано ${resourcePoints.length} ресурсных точек`);
}

// ---------------- РИСОВАНИЕ КОНВЕЕРОВ МЫШЬЮ ----------------

// Начало рисования конвеера от порта разделителя
function startConnectionDrawFromSplitter(e, splitterElement, portIndex) {
    const mapContainer = document.getElementById('map-container');
    const resourceSvg = document.getElementById('resource-connections');
    if (!mapContainer || !resourceSvg) return;
    removeNonVisualConnections(mapContainer);
    
    // Находим исходное соединение, которое идет к разделителю (содержит разделитель в pathElements)
    const sourceConnection = connections.find(conn => 
        conn.pathElements && 
        conn.pathElements.includes(splitterElement.id) &&
        !conn.splitterId // Это исходное соединение, а не выходное от разделителя
    );
    
    if (!sourceConnection) {
        // Если не найдено исходное соединение, ищем любое соединение с разделителем
        const anyConnection = connections.find(conn => 
            conn.pathElements && 
            conn.pathElements.includes(splitterElement.id)
        );
        
        if (!anyConnection) {
            alert('Разделитель не подключен к конвееру. Сначала подключите конвеер к разделителю.');
            return;
        }
        
        // Используем ресурс из найденного соединения
        isDrawingConnection = true;
        connectionDragSource = { 
            splitterId: splitterElement.id, 
            splitterOutputIndex: portIndex,
            resource: anyConnection.resource,
            isSplitter: true
        };
    } else {
        // Используем ресурс из исходного соединения
        isDrawingConnection = true;
        connectionDragSource = { 
            splitterId: splitterElement.id, 
            splitterOutputIndex: portIndex,
            resource: sourceConnection.resource,
            isSplitter: true
        };
    }
    
    const portElement = e.currentTarget;
    const mapRect = mapContainer.getBoundingClientRect();
    const portRect = portElement.getBoundingClientRect();
    const startX = portRect.left - mapRect.left + portRect.width / 2;
    const startY = portRect.top - mapRect.top + portRect.height / 2;
    
    // Инициализируем массив точек с начальной точкой
    if (mapViewMode === 'grid') {
        const snappedStart = snapPixelsToGrid(startX, startY, mapRect);
        connectionPathPoints = [{ x: snappedStart.x, y: snappedStart.y }];
    } else {
        connectionPathPoints = [{ x: startX, y: startY }];
    }
    
    // Создаём временный путь
    tempConnectionPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    tempConnectionPath.setAttribute('stroke', '#999');
    tempConnectionPath.setAttribute('stroke-width', '3');
    tempConnectionPath.setAttribute('fill', 'none');
    tempConnectionPath.setAttribute('stroke-dasharray', '6,4');
    tempConnectionPath.dataset.temp = '1';
    resourceSvg.appendChild(tempConnectionPath);
    
    const minDistance = 3; // Минимальное расстояние между точками (в пикселях)
    
    const onMove = (ev) => {
        if (!isDrawingConnection || !tempConnectionPath) return;
        
        let x = ev.clientX - mapRect.left;
        let y = ev.clientY - mapRect.top;
        
        // В детальном режиме ведём путь по узлам сетки
        if (mapViewMode === 'grid') {
            const snapped = snapPixelsToGrid(x, y, mapRect);
            x = snapped.x;
            y = snapped.y;
        }
        
        // Добавляем точку только если она достаточно далеко от предыдущей
        const lastPoint = connectionPathPoints[connectionPathPoints.length - 1];
        const distance = Math.sqrt(
            Math.pow(x - lastPoint.x, 2) + Math.pow(y - lastPoint.y, 2)
        );
        
        if (distance >= minDistance) {
            connectionPathPoints.push({ x, y });
            
            // Строим путь через все точки (полилиния)
            let pathData = `M ${connectionPathPoints[0].x} ${connectionPathPoints[0].y}`;
            for (let i = 1; i < connectionPathPoints.length; i++) {
                pathData += ` L ${connectionPathPoints[i].x} ${connectionPathPoints[i].y}`;
            }
            tempConnectionPath.setAttribute('d', pathData);
        }
    };
    
    const onUp = (ev) => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        
        if (tempConnectionPath) {
            tempConnectionPath.remove();
            tempConnectionPath = null;
        }
        
        if (!isDrawingConnection) {
            connectionPathPoints = [];
            return;
        }
        isDrawingConnection = false;
        
        const target = ev.target;
        if (!target || !target.classList || !target.classList.contains('facility-port')) {
            connectionDragSource = null;
            connectionPathPoints = [];
            return;
        }
        
        const targetPortType = target.getAttribute('data-port-type');
        const rawTargetPortIndex = parseInt(target.getAttribute('data-port-index') || '0', 10);
        const toFacilityId = target.closest('.facility')?.getAttribute('data-facility-id');
        
        if (!toFacilityId || !connectionDragSource || targetPortType !== 'input') {
            connectionDragSource = null;
            connectionPathPoints = [];
            return;
        }
        
        const toFacility = facilities.find(f => f.id === toFacilityId);
        if (!toFacility) {
            connectionDragSource = null;
            connectionPathPoints = [];
            return;
        }
        
        // Добавляем конечную точку (точка входа)
        const toPortElement = target.closest('.facility-port');
        if (toPortElement) {
            const toPortRect = toPortElement.getBoundingClientRect();
            let endX = toPortRect.left - mapRect.left + toPortRect.width / 2;
            let endY = toPortRect.top - mapRect.top + toPortRect.height / 2;
            
            if (mapViewMode === 'grid') {
                const snappedEnd = snapPixelsToGrid(endX, endY, mapRect);
                endX = snappedEnd.x;
                endY = snappedEnd.y;
            }
            
            // Добавляем конечную точку, если она не совпадает с последней
            const lastPoint = connectionPathPoints[connectionPathPoints.length - 1];
            const minDistance = 3;
            const distanceToEnd = Math.sqrt(
                Math.pow(endX - lastPoint.x, 2) + Math.pow(endY - lastPoint.y, 2)
            );
            if (distanceToEnd >= minDistance) {
                connectionPathPoints.push({ x: endX, y: endY });
            }
        }
        
        // Создаем соединение от разделителя к структуре
        // Находим исходное соединение, которое идет к разделителю
        const originalConnection = connections.find(conn => 
            conn.pathElements && 
            conn.pathElements.includes(splitterElement.id)
        );
        
        if (!originalConnection) {
            alert('Не найдено исходное соединение для разделителя.');
            connectionDragSource = null;
            connectionPathPoints = [];
            return;
        }
        
        // Создаем новое соединение от исходного источника к целевой структуре
        const fromFacility = facilities.find(f => f.id === originalConnection.from);
        if (!fromFacility) {
            connectionDragSource = null;
            connectionPathPoints = [];
            return;
        }
        
        // Проверяем, существует ли уже соединение между этими портами
        const existingConnection = connections.find(c => 
            c.from === fromFacility.id && 
            c.to === toFacility.id &&
            c.fromPortIndex === originalConnection.fromPortIndex &&
            c.toPortIndex === rawTargetPortIndex
        );
        
        if (existingConnection) {
            // Если старая связь разорвана/некорректна, разрешаем проложить новую
            const canReplaceExisting =
                isConnectionPathBroken(existingConnection) ||
                !isConnectionPathIntact(existingConnection);
            
            if (canReplaceExisting) {
                connections = connections.filter(c => c.id !== existingConnection.id);
                document.querySelectorAll(`[data-connection-id="${existingConnection.id}"]`).forEach(el => el.remove());
            } else {
                alert('Между этими точками входа и выхода уже существует конвеер.');
                connectionDragSource = null;
                connectionPathPoints = [];
                return;
            }
        }
        
        // Создаем новое соединение
        const newConnection = {
            id: `conn_${Date.now()}_${Math.random()}`,
            from: fromFacility.id,
            to: toFacility.id,
            resource: connectionDragSource.resource,
            rate: originalConnection.rate || 100,
            currentRate: 0,
            isBlocked: false,
            lastTransferTime: 0,
            pathPoints: connectionPathPoints,
            fromPortIndex: originalConnection.fromPortIndex,
            toPortIndex: rawTargetPortIndex,
            pathElements: [splitterElement.id], // Разделитель в пути
            splitterId: splitterElement.id,
            splitterOutputIndex: portIndex
        };
        
        connections.push(newConnection);
        updateConnections();
        saveMapState();
        
        connectionDragSource = null;
        connectionPathPoints = [];
    };
    
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
}

function startConnectionDraw(e, facility, portType, portIndex) {
    const mapContainer = document.getElementById('map-container');
    const resourceSvg = document.getElementById('resource-connections');
    if (!mapContainer || !resourceSvg) return;
    
    // Убрана проверка на один конвеер от точки выхода - теперь можно создавать несколько конвееров с одинаковым ресурсом
    
    isDrawingConnection = true;
    connectionDragSource = { facilityId: facility.id, portType, portIndex };
    
    const portElement = e.currentTarget;
    const mapRect = mapContainer.getBoundingClientRect();
    const portRect = portElement.getBoundingClientRect();
    const startX = portRect.left - mapRect.left + portRect.width / 2;
    const startY = portRect.top - mapRect.top + portRect.height / 2;
    
    // Инициализируем массив точек с начальной точкой
    connectionPathPoints = [{ x: startX, y: startY }];
    
    // Создаём временный путь
    tempConnectionPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    tempConnectionPath.setAttribute('stroke', '#999');
    tempConnectionPath.setAttribute('stroke-width', '3');
    tempConnectionPath.setAttribute('fill', 'none');
    tempConnectionPath.setAttribute('stroke-dasharray', '6,4');
    tempConnectionPath.dataset.temp = '1';
    resourceSvg.appendChild(tempConnectionPath);
    
    let lastPointTime = Date.now();
    const minDistance = 3; // Минимальное расстояние между точками (в пикселях)
    
    const onMove = (ev) => {
        if (!isDrawingConnection || !tempConnectionPath) return;
        
        const x = ev.clientX - mapRect.left;
        const y = ev.clientY - mapRect.top;
        
        // Добавляем точку только если она достаточно далеко от предыдущей
        const lastPoint = connectionPathPoints[connectionPathPoints.length - 1];
        const distance = Math.sqrt(
            Math.pow(x - lastPoint.x, 2) + Math.pow(y - lastPoint.y, 2)
        );
        
        if (distance >= minDistance) {
            connectionPathPoints.push({ x, y });
            
            // Строим путь через все точки (полилиния)
            let pathData = `M ${connectionPathPoints[0].x} ${connectionPathPoints[0].y}`;
            for (let i = 1; i < connectionPathPoints.length; i++) {
                pathData += ` L ${connectionPathPoints[i].x} ${connectionPathPoints[i].y}`;
            }
            tempConnectionPath.setAttribute('d', pathData);
        }
    };
    
    const onUp = (ev) => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        
        if (tempConnectionPath) {
            tempConnectionPath.remove();
            tempConnectionPath = null;
        }
        
        if (!isDrawingConnection) {
            connectionPathPoints = [];
            return;
        }
        isDrawingConnection = false;
        
        const target = ev.target;
        const isFacilityPortTarget = !!(target && target.classList && target.classList.contains('facility-port'));
        const isSplitterInputTarget = !!(target &&
            target.classList &&
            target.classList.contains('conveyor-element-port') &&
            target.classList.contains('input-port') &&
            target.getAttribute('data-element-id'));
        if (!isFacilityPortTarget && !isSplitterInputTarget) {
            connectionDragSource = null;
            connectionPathPoints = [];
            return;
        }
        
        const targetPortType = target.getAttribute('data-port-type');
        const rawTargetPortIndex = parseInt(target.getAttribute('data-port-index') || '0', 10);
        const toFacilityId = target.closest('.facility')?.getAttribute('data-facility-id');
        const targetSplitterId = target.getAttribute('data-element-id');
        
        if (!connectionDragSource) {
            connectionDragSource = null;
            connectionPathPoints = [];
            return;
        }
        
        const fromFacility = facilities.find(f => f.id === connectionDragSource.facilityId);
        const toFacility = toFacilityId ? facilities.find(f => f.id === toFacilityId) : null;
        if (!fromFacility) {
            connectionDragSource = null;
            connectionPathPoints = [];
            return;
        }
        
        const isValidDirection = connectionDragSource.portType === 'output' && targetPortType === 'input';
        if (!isValidDirection) {
            alert('Конвеер должен идти от точки выхода к точке входа. Начните с точки выхода (справа) и закончите на точке входа (слева).');
            connectionDragSource = null;
            connectionPathPoints = [];
            if (tempConnectionPath) {
                tempConnectionPath.remove();
                tempConnectionPath = null;
            }
            return;
        }
        
        // Определяем направление: всегда от точки ВЫХОДА к точке ВХОДА
        const sourceFacility = fromFacility;
        const sourcePortIndex = connectionDragSource.portIndex;
        const targetFacility = toFacility;
        const targetPortIndex = rawTargetPortIndex;
        
        // Ресурс берём из настроек точки выхода
        const portResources = sourceFacility.outputPortResources || {};
        const resource = portResources[sourcePortIndex];
        if (!resource) {
            alert('У этой точки выхода не выбран ресурс. Кликни по ней правой кнопкой и выбери ресурс.');
            connectionDragSource = null;
            connectionPathPoints = [];
            return;
        }
        
        // Добавляем конечную точку (точка входа)
        const toPortElement = target.closest('.facility-port');
        if (toPortElement) {
            const toPortRect = toPortElement.getBoundingClientRect();
            const endX = toPortRect.left - mapRect.left + toPortRect.width / 2;
            const endY = toPortRect.top - mapRect.top + toPortRect.height / 2;
            
            // Добавляем конечную точку, если она не совпадает с последней
            const lastPoint = connectionPathPoints[connectionPathPoints.length - 1];
            const minDistance = 3;
            const distanceToEnd = Math.sqrt(
                Math.pow(endX - lastPoint.x, 2) + Math.pow(endY - lastPoint.y, 2)
            );
            if (distanceToEnd > minDistance) {
                connectionPathPoints.push({ x: endX, y: endY });
            }
        }
        
        // Поддержка подключения к входу разделителя
        if (isSplitterInputTarget && targetSplitterId) {
            createConnectionToSplitterInput(
                sourceFacility,
                sourcePortIndex,
                targetSplitterId,
                resource,
                connectionPathPoints,
                100
            );
            connectionDragSource = null;
            connectionPathPoints = [];
            return;
        }
        
        if (!targetFacility) {
            connectionDragSource = null;
            connectionPathPoints = [];
            return;
        }
        
        // Подсказываем createConnectionWithResource, какие порты использовать
        connectionDragSource = {
            facilityId: sourceFacility.id,
            portType: 'output',
            portIndex: sourcePortIndex,
            pathPoints: connectionPathPoints // Передаем массив точек
        };
        targetFacility.__lastInputPortIndex = targetPortIndex;
        
        createConnectionWithResource(sourceFacility, targetFacility, resource, 100);
        
        connectionDragSource = null;
        connectionPathPoints = []; // Очищаем массив точек
    };
    
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
}

// ---------------- РИСОВАНИЕ ЭЛЕКТРИЧЕСКИХ ЦЕПЕЙ МЫШЬЮ ----------------

function startPowerConnectionDraw(e, facility) {
    const mapContainer = document.getElementById('map-container');
    if (!mapContainer) return;
    
    let powerSvg = document.getElementById('power-connections');
    if (!powerSvg) {
        // Если powerSvg еще не создан, создаем его
        powerSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        powerSvg.setAttribute('class', 'connections-svg power-connections');
        powerSvg.setAttribute('id', 'power-connections');
        powerSvg.style.position = 'absolute';
        powerSvg.style.left = '0';
        powerSvg.style.top = '0';
        powerSvg.style.width = '100%';
        powerSvg.style.height = '100%';
        powerSvg.style.pointerEvents = 'none';
        powerSvg.style.zIndex = '4';
        mapContainer.appendChild(powerSvg);
    }
    
    // Источником может быть только электростанция или подстанция
    if (facility.type !== 'power' && facility.type !== 'substation') {
        alert('Выберите электростанцию или подстанцию как источник питания');
        return;
    }
    
    isDrawingPowerConnection = true;
    powerConnectionSource = { facilityId: facility.id };
    
    const facilityElement = document.getElementById(facility.id);
    if (!facilityElement) return;
    
    const mapRect = mapContainer.getBoundingClientRect();
    const facilityRect = facilityElement.getBoundingClientRect();
    const startX = facilityRect.left - mapRect.left + facilityRect.width / 2;
    const startY = facilityRect.top - mapRect.top + facilityRect.height / 2;
    
    // Инициализируем массив точек с начальной точкой
    powerConnectionPathPoints = [{ x: startX, y: startY }];
    
    // Создаём временный путь
    tempPowerConnectionPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    tempPowerConnectionPath.setAttribute('stroke', '#ffd700');
    tempPowerConnectionPath.setAttribute('stroke-width', '6');
    tempPowerConnectionPath.setAttribute('fill', 'none');
    tempPowerConnectionPath.setAttribute('stroke-dasharray', '6,4');
    tempPowerConnectionPath.dataset.temp = '1';
    powerSvg.appendChild(tempPowerConnectionPath);
    
    const minDistance = 3; // Минимальное расстояние между точками (в пикселях)
    
    const onMove = (ev) => {
        if (!isDrawingPowerConnection || !tempPowerConnectionPath) return;
        
        const x = ev.clientX - mapRect.left;
        const y = ev.clientY - mapRect.top;
        
        // Добавляем точку только если она достаточно далеко от предыдущей
        const lastPoint = powerConnectionPathPoints[powerConnectionPathPoints.length - 1];
        const distance = Math.sqrt(
            Math.pow(x - lastPoint.x, 2) + Math.pow(y - lastPoint.y, 2)
        );
        
        if (distance >= minDistance) {
            powerConnectionPathPoints.push({ x, y });
            
            // Строим путь через все точки (полилиния)
            let pathData = `M ${powerConnectionPathPoints[0].x} ${powerConnectionPathPoints[0].y}`;
            for (let i = 1; i < powerConnectionPathPoints.length; i++) {
                pathData += ` L ${powerConnectionPathPoints[i].x} ${powerConnectionPathPoints[i].y}`;
            }
            tempPowerConnectionPath.setAttribute('d', pathData);
        }
    };
    
    const onUp = (ev) => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        
        if (tempPowerConnectionPath) {
            tempPowerConnectionPath.remove();
            tempPowerConnectionPath = null;
        }
        
        if (!isDrawingPowerConnection) {
            powerConnectionPathPoints = [];
            return;
        }
        isDrawingPowerConnection = false;
        
        // Проверяем, был ли клик по другой структуре
        const target = ev.target;
        const targetFacilityElement = target.closest('.facility');
        
        if (!targetFacilityElement) {
            powerConnectionSource = null;
            powerConnectionPathPoints = [];
            return;
        }
        
        const toFacilityId = targetFacilityElement.getAttribute('data-facility-id');
        if (!toFacilityId || !powerConnectionSource) {
            powerConnectionSource = null;
            powerConnectionPathPoints = [];
            return;
        }
        
        const fromFacility = facilities.find(f => f.id === powerConnectionSource.facilityId);
        const toFacility = facilities.find(f => f.id === toFacilityId);
        if (!fromFacility || !toFacility || fromFacility.id === toFacility.id) {
            powerConnectionSource = null;
            powerConnectionPathPoints = [];
            return;
        }
        
        // Добавляем конечную точку (центр целевой структуры)
        const toFacilityElement = document.getElementById(toFacility.id);
        if (toFacilityElement) {
            const toFacilityRect = toFacilityElement.getBoundingClientRect();
            const endX = toFacilityRect.left - mapRect.left + toFacilityRect.width / 2;
            const endY = toFacilityRect.top - mapRect.top + toFacilityRect.height / 2;
            
            // Добавляем конечную точку, если она не совпадает с последней
            const lastPoint = powerConnectionPathPoints[powerConnectionPathPoints.length - 1];
            const distanceToEnd = Math.sqrt(
                Math.pow(endX - lastPoint.x, 2) + Math.pow(endY - lastPoint.y, 2)
            );
            if (distanceToEnd > minDistance) {
                powerConnectionPathPoints.push({ x: endX, y: endY });
            }
        }
        
        // Создаем электрическую связь с сохраненным путем
        createPowerConnectionWithPath(fromFacility, toFacility, powerConnectionPathPoints);
        
        powerConnectionSource = null;
        powerConnectionPathPoints = [];
    };
    
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
}

// ---------------- ЧЕРТЕЖИ КАРТЫ ----------------

const BLUEPRINTS_KEY = 'production_map_blueprints';

function initializeBlueprints() {
    try {
        const saved = localStorage.getItem(BLUEPRINTS_KEY);
        if (saved) {
            blueprints = JSON.parse(saved) || [];
        } else {
            blueprints = [];
        }
    } catch (e) {
        console.error('Ошибка загрузки чертежей:', e);
        blueprints = [];
    }
    refreshBlueprintSelect();
}

function refreshBlueprintSelect() {
    const select = document.getElementById('blueprint-select');
    if (!select) return;
    
    select.innerHTML = '<option value="">-- Выберите чертеж --</option>';
    blueprints.forEach(bp => {
        const opt = document.createElement('option');
        opt.value = bp.id;
        opt.textContent = bp.name;
        select.appendChild(opt);
    });
}

function saveBlueprint() {
    try {
        const name = prompt('Введите имя чертежа:');
        if (!name) return;
        
        const blueprint = {
            id: `bp_${Date.now()}_${Math.random()}`,
            name: name,
            state: {
                facilities: JSON.parse(JSON.stringify(facilities)),
                connections: JSON.parse(JSON.stringify(connections)),
                powerConnections: JSON.parse(JSON.stringify(powerConnections)),
                conveyorElements: JSON.parse(JSON.stringify(window.conveyorElements || [])),
                facilityCounter: facilityCounter
            }
        };
        
        blueprints.push(blueprint);
        localStorage.setItem(BLUEPRINTS_KEY, JSON.stringify(blueprints));
        refreshBlueprintSelect();
        alert('Чертеж сохранён.');
    } catch (e) {
        console.error('Ошибка сохранения чертежа:', e);
        alert('Не удалось сохранить чертеж.');
    }
}

function loadSelectedBlueprint() {
    const select = document.getElementById('blueprint-select');
    if (!select || !select.value) {
        alert('Сначала выберите чертеж из списка.');
        return;
    }
    
    const blueprint = blueprints.find(bp => bp.id === select.value);
    if (!blueprint) {
        alert('Чертеж не найден.');
        return;
    }
    
    if (!confirm('Загрузить чертеж? Текущая карта будет очищена.')) {
        return;
    }
    
    try {
        // Останавливаем симуляцию
        if (isSimulationRunning) {
            stopSimulation();
        }
        
        // Очищаем текущую карту (похоже на resetMap, но без диалога)
        facilities = [];
        connections = [];
        powerConnections = [];
        window.conveyorElements = [];
        facilityCounter = 0;
        selectedFacility = null;
        connectionSource = null;
        powerSource = null;
        draggedFacility = null;
        dragOffset = { x: 0, y: 0 };
        
        const mapContainer = document.getElementById('map-container');
        if (mapContainer) {
            const facilitiesToRemove = mapContainer.querySelectorAll('.facility');
            facilitiesToRemove.forEach(f => f.remove());
        }
        clearConveyorElementsFromDom();
        document.querySelectorAll('.connections-svg').forEach(svg => svg.remove());
        document.querySelectorAll('.connection-label-container').forEach(cont => cont.remove());
        
        // Применяем состояние из чертежа
        const state = blueprint.state;
        facilities = JSON.parse(JSON.stringify(state.facilities || []));
        connections = JSON.parse(JSON.stringify(state.connections || []));
        powerConnections = JSON.parse(JSON.stringify(state.powerConnections || []));
        window.conveyorElements = JSON.parse(JSON.stringify(state.conveyorElements || []));
        sanitizeConveyorElements();
        facilityCounter = state.facilityCounter || facilities.length;
        
        facilities.forEach(facility => {
            renderFacility(facility);
        });
        updateConnections();
        updateMonitoring();
        saveMapState();
        
        alert('Чертеж загружен.');
    } catch (e) {
        console.error('Ошибка загрузки чертежа:', e);
        alert('Не удалось загрузить чертеж.');
    }
}

function deleteSelectedBlueprint() {
    const select = document.getElementById('blueprint-select');
    if (!select || !select.value) {
        alert('Сначала выберите чертеж для удаления.');
        return;
    }
    
    if (!confirm('Удалить выбранный чертеж?')) {
        return;
    }
    
    try {
        blueprints = blueprints.filter(bp => bp.id !== select.value);
        localStorage.setItem(BLUEPRINTS_KEY, JSON.stringify(blueprints));
        refreshBlueprintSelect();
        alert('Чертеж удалён.');
    } catch (e) {
        console.error('Ошибка удаления чертежа:', e);
        alert('Не удалось удалить чертеж.');
    }
}

// Проверка возможности размещения структуры в точке
function canPlaceFacilityAt(data, x, y) {
    // Заводской центр, склады, заводы, электростанции и конвеерные элементы можно размещать везде
    if (data.type === 'hub' || data.type === 'storage' || 
        data.type === 'production' || data.type === 'chemical' || data.type === 'bio' ||
        data.type === 'power' || data.type === 'substation' || data.type === 'conveyor') {
        return true;
    }
    
    // Для добывающих структур проверяем близость к ресурсным точкам
    if (data.type === 'mining') {
        const mapContainer = document.getElementById('map-container');
        if (!mapContainer) return true;
        
        const resourcePoints = mapContainer.querySelectorAll('.resource-point');
        let canPlace = false;
        
        // Определяем требуемый тип ресурсной точки
        let requiredType = '';
        if (data.facility === 'iron_mine') {
            requiredType = 'iron-ore';
        } else if (data.facility === 'coal_mine') {
            requiredType = 'coal';
        } else if (data.facility === 'water_well') {
            requiredType = 'water';
        } else if (data.facility === 'sulfur_mine') {
            requiredType = 'sulfur';
        } else if (data.facility === 'nitrogen_extractor') {
            requiredType = 'nitrogen';
        } else {
            // Для других шахт (известняк, бокситы) можно размещать везде
            return true;
        }
        
        // Проверяем близость к ресурсной точке нужного типа
        resourcePoints.forEach(point => {
            if (point.getAttribute('data-resource-type') === requiredType) {
                const rect = mapContainer.getBoundingClientRect();
                const pointRect = point.getBoundingClientRect();
                const pointX = ((pointRect.left + pointRect.width / 2 - rect.left) / rect.width) * 100;
                const pointY = ((pointRect.top + pointRect.height / 2 - rect.top) / rect.height) * 100;
                
                // Проверяем расстояние (в пределах 2% от центра точки — почти строго по точке)
                const distance = Math.sqrt(Math.pow(x - pointX, 2) + Math.pow(y - pointY, 2));
                if (distance <= 2) {
                    canPlace = true;
                }
            }
        });
        
        return canPlace;
    }
    
    return true;
}

// Делаем функции доступными глобально для вызова из HTML
window.stopSimulation = stopSimulation;
window.fullResetMap = fullResetMap;
window.resetMap = resetMap;
window.startSimulation = startSimulation;
window.toggleConnectionMode = toggleConnectionMode;
window.togglePowerMode = togglePowerMode;
window.toggleMoveMode = toggleMoveMode;
window.saveBlueprint = saveBlueprint;
window.loadSelectedBlueprint = loadSelectedBlueprint;
window.deleteSelectedBlueprint = deleteSelectedBlueprint;
window.selectResourceForOutputPort = selectResourceForOutputPort;
window.closeResourceSelectionModal = closeResourceSelectionModal;

window.onclick = function(event) {
    const modal = document.getElementById('connection-modal');
    if (event.target === modal) {
        closeConnectionModal();
    }
}
