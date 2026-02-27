"""Основное приложение Flask"""
from flask import Flask, render_template, request, jsonify
from flask_cors import CORS
from models.resource import Resource, Equipment
from models.recipe import Recipe
from models.production_plan import ProductionState
from planner.production_planner import ProductionPlanner
from planner.complex_planner import ComplexPlanner
from data.sample_data import get_sample_recipes
from data.resources_catalog import get_available_resources, get_available_equipment

app = Flask(__name__)
CORS(app)

# Инициализация планировщика с примерами рецептов
planner = ProductionPlanner(get_sample_recipes())
complex_planner = ComplexPlanner(planner)


@app.route('/')
def index():
    """Главная страница"""
    return render_template('index.html')


@app.route('/recipes')
def recipes_book():
    """Страница книги рецептов"""
    return render_template('recipes_book.html')


@app.route('/complex-plans')
def complex_plans():
    """Страница комплексных планов"""
    return render_template('complex_plans.html')


@app.route('/map')
def production_map():
    """Интерактивная карта производства"""
    return render_template('production_map.html')


@app.route('/api/analyze', methods=['POST'])
def analyze():
    """Анализ текущего состояния и генерация планов"""
    try:
        data = request.json
        
        # Создание состояния производства
        state = ProductionState()
        state.available_time = float(data.get('available_time', 0))
        
        # Добавление ресурсов
        for resource_data in data.get('resources', []):
            resource = Resource(
                id=resource_data['id'],
                name=resource_data['name'],
                unit=resource_data.get('unit', 'шт'),
                quantity=float(resource_data['quantity']),
                cost_per_unit=float(resource_data.get('cost_per_unit', 0))
            )
            state.resources[resource.id] = resource
        
        # Добавление оборудования
        for equipment_data in data.get('equipment', []):
            equipment = Equipment(
                id=equipment_data['id'],
                name=equipment_data['name'],
                type=equipment_data.get('type', 'general'),
                capacity=float(equipment_data.get('capacity', 1)),
                available=equipment_data.get('available', True),
                maintenance_time=float(equipment_data.get('maintenance_time', 0))
            )
            state.equipment[equipment.id] = equipment
        
        # Поиск доступных рецептов
        available_recipes_data = planner.find_available_recipes(state)
        
        # Преобразуем в формат для ответа
        available_recipes_list = []
        for item in available_recipes_data:
            recipe = item['recipe']
            variant_index = item.get('variant_index')
            recipe_dict = recipe.to_dict(variant_index)
            if variant_index is not None:
                recipe_dict['variant_name'] = recipe.variants[variant_index].name
            available_recipes_list.append(recipe_dict)
        
        # Генерация планов
        plans = planner.generate_all_plans(state)
        
        return jsonify({
            'success': True,
            'available_recipes': available_recipes_list,
            'plans': [p.to_dict() for p in plans],
            'state': state.to_dict()
        })
    
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 400


@app.route('/api/recipes', methods=['GET'])
def get_recipes():
    """Получить все доступные рецепты"""
    return jsonify({
        'success': True,
        'recipes': [r.to_dict() for r in planner.recipes]
    })


@app.route('/api/resources', methods=['GET'])
def get_resources():
    """Получить каталог доступных ресурсов"""
    return jsonify({
        'success': True,
        'resources': get_available_resources()
    })


@app.route('/api/equipment', methods=['GET'])
def get_equipment_catalog():
    """Получить каталог доступного оборудования"""
    return jsonify({
        'success': True,
        'equipment': get_available_equipment()
    })


@app.route('/api/complex-plans', methods=['POST'])
def get_complex_plans():
    """Получить комплексные планы для целевого продукта"""
    try:
        data = request.json
        target_product = data.get('target_product', '')
        
        # Создание состояния производства
        state = ProductionState()
        state.available_time = float(data.get('available_time', 1000))
        
        # Добавление ресурсов
        for resource_data in data.get('resources', []):
            resource = Resource(
                id=resource_data['id'],
                name=resource_data['name'],
                unit=resource_data.get('unit', 'шт'),
                quantity=float(resource_data['quantity']),
                cost_per_unit=float(resource_data.get('cost_per_unit', 0))
            )
            state.resources[resource.id] = resource
        
        # Добавление оборудования
        for equipment_data in data.get('equipment', []):
            equipment = Equipment(
                id=equipment_data['id'],
                name=equipment_data['name'],
                type=equipment_data.get('type', 'general'),
                capacity=float(equipment_data.get('capacity', 1)),
                available=equipment_data.get('available', True),
                maintenance_time=float(equipment_data.get('maintenance_time', 0))
            )
            state.equipment[equipment.id] = equipment
        
        # Поиск комплексных планов
        chains = complex_planner.find_production_chains(target_product, state)
        
        return jsonify({
            'success': True,
            'chains': [c.to_dict() for c in chains]
        })
    
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 400


@app.route('/api/test-recipe', methods=['POST'])
def test_recipe():
    """Тестирование конкретного рецепта с заданными ресурсами"""
    try:
        data = request.json
        recipe_id = data.get('recipe_id')
        variant_index = data.get('variant_index')  # может быть None
        
        # Находим рецепт
        recipe = None
        for r in planner.recipes:
            if r.id == recipe_id:
                recipe = r
                break
        
        if not recipe:
            return jsonify({
                'success': False,
                'error': 'Рецепт не найден'
            }), 404
        
        # Создаем состояние производства
        state = ProductionState()
        state.available_time = float(data.get('available_time', 1000))
        
        # Добавление ресурсов
        for resource_data in data.get('resources', []):
            resource = Resource(
                id=resource_data['id'],
                name=resource_data['name'],
                unit=resource_data.get('unit', 'шт'),
                quantity=float(resource_data['quantity']),
                cost_per_unit=float(resource_data.get('cost_per_unit', 0))
            )
            state.resources[resource.id] = resource
        
        # Добавление оборудования
        for equipment_data in data.get('equipment', []):
            equipment = Equipment(
                id=equipment_data['id'],
                name=equipment_data['name'],
                type=equipment_data.get('type', 'general'),
                capacity=float(equipment_data.get('capacity', 1)),
                available=equipment_data.get('available', True),
                maintenance_time=float(equipment_data.get('maintenance_time', 0))
            )
            state.equipment[equipment.id] = equipment
        
        # Проверяем возможность производства
        available_resources = {r_id: r.quantity for r_id, r in state.resources.items()}
        available_equipment = {e_id: e.available for e_id, e in state.equipment.items()}
        
        can_produce = recipe.can_produce(available_resources, available_equipment, state.available_time, variant_index)
        
        # Создаем план если возможно
        plan = None
        if can_produce:
            plan = planner.create_plan(recipe, state, variant_index=variant_index)
        
        return jsonify({
            'success': True,
            'can_produce': can_produce,
            'recipe': recipe.to_dict(variant_index),
            'plan': plan.to_dict() if plan else None
        })
    
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 400


if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=5000)


