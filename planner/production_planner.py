"""Алгоритм планирования производства"""
from typing import List, Dict
from models.recipe import Recipe
from models.resource import Resource
from models.production_plan import ProductionPlan, ProductionState


class ProductionPlanner:
    """Планировщик производства"""
    
    def __init__(self, recipes: List[Recipe]):
        self.recipes = recipes
    
    def find_available_recipes(self, state: ProductionState, include_variants: bool = True) -> List[Dict]:
        """Находит все доступные рецепты для текущего состояния, включая варианты"""
        available_recipes = []
        
        # Подготовка данных о доступности
        available_resources = {r_id: r.quantity for r_id, r in state.resources.items()}
        available_equipment = {e_id: e.available for e_id, e in state.equipment.items()}
        
        for recipe in self.recipes:
            # Проверяем базовый рецепт
            if recipe.can_produce(available_resources, available_equipment, state.available_time):
                available_recipes.append({
                    'recipe': recipe,
                    'variant_index': None
                })
            
            # Проверяем варианты
            if include_variants:
                for idx, variant in enumerate(recipe.variants):
                    if recipe.can_produce(available_resources, available_equipment, state.available_time, idx):
                        available_recipes.append({
                            'recipe': recipe,
                            'variant_index': idx
                        })
        
        return available_recipes
    
    def create_plan(self, recipe: Recipe, state: ProductionState, 
                    max_batches: int = None, variant_index: int = None) -> ProductionPlan:
        """Создает план производства для рецепта с опциональным вариантом"""
        # Выбираем ресурсы и параметры в зависимости от варианта
        resources_to_check = recipe.required_resources
        production_time = recipe.production_time
        success_rate = recipe.success_rate
        waste_percentage = recipe.waste_percentage
        
        if variant_index is not None and 0 <= variant_index < len(recipe.variants):
            variant = recipe.variants[variant_index]
            resources_to_check = variant.required_resources
            production_time = recipe.production_time * variant.production_time_multiplier
            success_rate = variant.success_rate
            waste_percentage = variant.waste_percentage
        
        # Подготовка данных
        available_resources = {r_id: r.quantity for r_id, r in state.resources.items()}
        available_equipment = {e_id: e.available for e_id, e in state.equipment.items()}
        
        # Определяем максимальное количество партий
        batches = 1
        
        if max_batches is None:
            # Вычисляем максимальное количество партий на основе ресурсов
            max_batches_by_resources = []
            for resource_id, required_qty in resources_to_check.items():
                if resource_id in available_resources:
                    max_batches_by_resources.append(
                        int(available_resources[resource_id] / required_qty)
                    )
            
            # Максимальное количество партий по времени
            max_batches_by_time = int(state.available_time / production_time)
            
            # Берем минимум из всех ограничений
            if max_batches_by_resources:
                max_batches = min(min(max_batches_by_resources), max_batches_by_time)
            else:
                max_batches = max_batches_by_time
            
            batches = max(1, max_batches)
        else:
            batches = max_batches
        
        # Расчет параметров плана
        total_time = batches * production_time
        total_cost = batches * recipe.calculate_cost(state.resources, variant_index)
        expected_output = batches * recipe.product_quantity * success_rate * (1 - waste_percentage)
        success_probability = success_rate ** batches  # вероятность успеха всех партий
        efficiency = recipe.calculate_efficiency(state.resources, variant_index)
        
        # Формируем название с вариантом
        recipe_name = recipe.name
        if variant_index is not None and 0 <= variant_index < len(recipe.variants):
            recipe_name = f"{recipe.name} ({recipe.variants[variant_index].name})"
        
        return ProductionPlan(
            recipe_id=recipe.id,
            recipe_name=recipe_name,
            batches=batches,
            total_time=total_time,
            total_cost=total_cost,
            expected_output=expected_output,
            success_probability=success_probability,
            efficiency=efficiency
        )
    
    def generate_all_plans(self, state: ProductionState) -> List[ProductionPlan]:
        """Генерирует планы для всех доступных рецептов, включая варианты"""
        available_recipes = self.find_available_recipes(state, include_variants=True)
        plans = []
        
        for item in available_recipes:
            recipe = item['recipe']
            variant_index = item.get('variant_index')
            plan = self.create_plan(recipe, state, variant_index=variant_index)
            plans.append(plan)
        
        # Сортируем по эффективности (от большей к меньшей)
        plans.sort(key=lambda p: p.efficiency, reverse=True)
        
        return plans
    
    def optimize_plan(self, state: ProductionState, target_product: str = None) -> List[ProductionPlan]:
        """Оптимизирует план производства"""
        plans = self.generate_all_plans(state)
        
        if target_product:
            # Фильтруем по целевому продукту
            plans = [p for p in plans if p.recipe_name.lower() == target_product.lower()]
        
        return plans


