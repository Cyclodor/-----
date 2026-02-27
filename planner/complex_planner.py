"""Планировщик комплексных планов производства"""
from typing import List, Dict, Optional
from models.recipe import Recipe
from models.production_plan import ProductionState
from models.complex_plan import ComplexPlan, ProductionStep
from planner.production_planner import ProductionPlanner


class ComplexPlanner:
    """Планировщик комплексных планов с цепочками производства"""
    
    def __init__(self, planner: ProductionPlanner):
        self.planner = planner
    
    def find_production_chains(self, target_product: str, state: ProductionState) -> List[ComplexPlan]:
        """Находит цепочки производства для целевого продукта"""
        chains = []
        
        # Поиск всех рецептов, которые производят целевой продукт
        target_recipes = [r for r in self.planner.recipes if r.product_name.lower() == target_product.lower()]
        
        for recipe in target_recipes:
            chain = self._build_chain(recipe, state, set())
            if chain:
                chains.append(chain)
        
        return chains
    
    def _build_chain(self, recipe: Recipe, state: ProductionState, visited: set) -> Optional[ComplexPlan]:
        """Строит цепочку производства для рецепта"""
        if recipe.id in visited:
            return None
        
        visited.add(recipe.id)
        
        # Проверяем, можем ли произвести напрямую
        available_resources = {r_id: r.quantity for r_id, r in state.resources.items()}
        available_equipment = {e_id: e.available for e_id, e in state.equipment.items()}
        
        if recipe.can_produce(available_resources, available_equipment, state.available_time):
            # Можно произвести напрямую
            plan = self.planner.create_plan(recipe, state)
            complex_plan = ComplexPlan(
                id=f"chain_{recipe.id}",
                name=f"Цепочка: {recipe.product_name}",
                description=f"Прямое производство {recipe.product_name}",
                final_product=recipe.product_name
            )
            complex_plan.steps.append(ProductionStep(
                recipe_id=recipe.id,
                recipe_name=recipe.name,
                step_number=1,
                plan=plan
            ))
            complex_plan.total_time = plan.total_time
            complex_plan.total_cost = plan.total_cost
            complex_plan.total_output = plan.expected_output
            return complex_plan
        
        # Ищем промежуточные продукты
        steps = []
        step_num = 1
        
        # Проверяем каждый требуемый ресурс
        for resource_id, required_qty in recipe.required_resources.items():
            # Ищем рецепты, которые производят этот ресурс
            producer_recipes = [r for r in self.planner.recipes 
                              if r.product_name.lower() == resource_id.lower() or 
                              (resource_id in ['iron', 'alumina'] and r.product_name.lower() in [resource_id.lower(), 'железо', 'глинозем'])]
            
            if not producer_recipes:
                # Проверяем, есть ли ресурс в наличии
                if resource_id not in available_resources or available_resources[resource_id] < required_qty:
                    # Не можем произвести цепочку
                    continue
            
            # Если нашли рецепт-производитель, добавляем его в цепочку
            for producer_recipe in producer_recipes:
                if producer_recipe.id in visited:
                    continue
                
                # Рекурсивно строим цепочку для промежуточного продукта
                intermediate_chain = self._build_chain(producer_recipe, state, visited.copy())
                if intermediate_chain:
                    for step in intermediate_chain.steps:
                        step.step_number = step_num
                        steps.append(step)
                        step_num += 1
        
        # Добавляем финальный шаг
        if steps:  # Если есть промежуточные шаги
            final_plan = self.planner.create_plan(recipe, state)
            steps.append(ProductionStep(
                recipe_id=recipe.id,
                recipe_name=recipe.name,
                step_number=step_num,
                depends_on=list(range(1, step_num)),
                plan=final_plan
            ))
            
            complex_plan = ComplexPlan(
                id=f"chain_{recipe.id}_complex",
                name=f"Комплексная цепочка: {recipe.product_name}",
                description=f"Производство {recipe.product_name} через промежуточные продукты",
                final_product=recipe.product_name
            )
            complex_plan.steps = steps
            complex_plan.total_time = sum(s.plan.total_time for s in steps if s.plan)
            complex_plan.total_cost = sum(s.plan.total_cost for s in steps if s.plan)
            complex_plan.total_output = final_plan.expected_output
            
            return complex_plan
        
        return None
    
    def create_complex_plan(self, recipe_chain: List[str], state: ProductionState) -> Optional[ComplexPlan]:
        """Создает комплексный план из цепочки рецептов"""
        steps = []
        step_num = 1
        
        for recipe_id in recipe_chain:
            recipe = next((r for r in self.planner.recipes if r.id == recipe_id), None)
            if not recipe:
                continue
            
            plan = self.planner.create_plan(recipe, state)
            steps.append(ProductionStep(
                recipe_id=recipe.id,
                recipe_name=recipe.name,
                step_number=step_num,
                depends_on=[step_num - 1] if step_num > 1 else [],
                plan=plan
            ))
            step_num += 1
        
        if not steps:
            return None
        
        final_recipe = next((r for r in self.planner.recipes if r.id == recipe_chain[-1]), None)
        
        complex_plan = ComplexPlan(
            id=f"custom_chain_{'_'.join(recipe_chain)}",
            name=f"Комплексный план: {final_recipe.product_name if final_recipe else 'Неизвестно'}",
            description="Пользовательская цепочка производства",
            final_product=final_recipe.product_name if final_recipe else ""
        )
        complex_plan.steps = steps
        complex_plan.total_time = sum(s.plan.total_time for s in steps if s.plan)
        complex_plan.total_cost = sum(s.plan.total_cost for s in steps if s.plan)
        complex_plan.total_output = steps[-1].plan.expected_output if steps else 0
        
        return complex_plan






















