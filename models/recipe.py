"""Модель рецепта производства"""
from dataclasses import dataclass, field
from typing import Dict, List, Optional


@dataclass
class RecipeVariant:
    """Вариант пропорций рецепта"""
    name: str  # название варианта (например, "Стандартный", "Экономичный", "Высококачественный")
    required_resources: Dict[str, float]
    success_rate: float = 1.0
    waste_percentage: float = 0.0
    production_time_multiplier: float = 1.0  # множитель времени производства
    
    def to_dict(self) -> Dict:
        return {
            'name': self.name,
            'required_resources': self.required_resources,
            'success_rate': self.success_rate,
            'waste_percentage': self.waste_percentage,
            'production_time_multiplier': self.production_time_multiplier
        }


@dataclass
class Recipe:
    """Рецепт производства продукта"""
    id: str
    name: str
    product_name: str  # название производимого продукта
    product_quantity: float  # количество производимого продукта
    product_unit: str  # единица измерения продукта
    
    # Требуемые ресурсы: {resource_id: quantity} (базовый вариант)
    required_resources: Dict[str, float]
    
    # Требуемое оборудование: {equipment_id: hours}
    required_equipment: Dict[str, float]
    
    # Время производства (часы)
    production_time: float
    
    # Дополнительные параметры
    success_rate: float = 1.0  # коэффициент успешности (0.0 - 1.0)
    energy_cost: float = 0.0  # энергозатраты
    waste_percentage: float = 0.0  # процент отходов
    
    # Варианты пропорций
    variants: List[RecipeVariant] = field(default_factory=list)
    
    # Описание и категория
    description: str = ""
    category: str = "general"  # биохимия, металлургия, химия и т.д.
    
    def to_dict(self, variant_index: Optional[int] = None) -> Dict:
        """Преобразует рецепт в словарь, опционально с применением варианта"""
        resources = self.required_resources
        success_rate = self.success_rate
        waste_percentage = self.waste_percentage
        production_time = self.production_time
        
        if variant_index is not None and 0 <= variant_index < len(self.variants):
            variant = self.variants[variant_index]
            resources = variant.required_resources
            success_rate = variant.success_rate
            waste_percentage = variant.waste_percentage
            production_time = self.production_time * variant.production_time_multiplier
        
        return {
            'id': self.id,
            'name': self.name,
            'product_name': self.product_name,
            'product_quantity': self.product_quantity,
            'product_unit': self.product_unit,
            'required_resources': resources,
            'required_equipment': self.required_equipment,
            'production_time': production_time,
            'success_rate': success_rate,
            'energy_cost': self.energy_cost,
            'waste_percentage': waste_percentage,
            'variants': [v.to_dict() for v in self.variants],
            'description': self.description,
            'category': self.category
        }
    
    def get_variant(self, variant_index: int) -> Optional[RecipeVariant]:
        """Получить вариант по индексу"""
        if 0 <= variant_index < len(self.variants):
            return self.variants[variant_index]
        return None
    
    def can_produce(self, available_resources: Dict[str, float], 
                   available_equipment: Dict[str, bool],
                   available_time: float,
                   variant_index: Optional[int] = None) -> bool:
        """Проверяет, можно ли произвести продукт с текущими ресурсами"""
        # Выбираем ресурсы в зависимости от варианта
        resources_to_check = self.required_resources
        time_to_check = self.production_time
        
        if variant_index is not None and 0 <= variant_index < len(self.variants):
            variant = self.variants[variant_index]
            resources_to_check = variant.required_resources
            time_to_check = self.production_time * variant.production_time_multiplier
        
        # Проверка ресурсов
        for resource_id, required_qty in resources_to_check.items():
            if resource_id not in available_resources:
                return False
            if available_resources[resource_id] < required_qty:
                return False
        
        # Проверка оборудования
        for equipment_id, required_hours in self.required_equipment.items():
            if equipment_id not in available_equipment:
                return False
            if not available_equipment[equipment_id]:
                return False
        
        # Проверка времени
        if available_time < time_to_check:
            return False
        
        return True
    
    def calculate_cost(self, resources: Dict[str, 'Resource'], variant_index: Optional[int] = None) -> float:
        """Рассчитывает стоимость производства"""
        # Выбираем ресурсы в зависимости от варианта
        resources_to_check = self.required_resources
        if variant_index is not None and 0 <= variant_index < len(self.variants):
            resources_to_check = self.variants[variant_index].required_resources
        
        total_cost = 0.0
        
        # Стоимость ресурсов
        for resource_id, quantity in resources_to_check.items():
            if resource_id in resources:
                resource = resources[resource_id]
                total_cost += quantity * resource.cost_per_unit
        
        # Энергозатраты
        total_cost += self.energy_cost
        
        return total_cost
    
    def calculate_efficiency(self, resources: Dict[str, 'Resource'], variant_index: Optional[int] = None) -> float:
        """Рассчитывает эффективность производства (продукт/затраты)"""
        cost = self.calculate_cost(resources, variant_index)
        if cost == 0:
            return 0.0
        
        # Выбираем параметры в зависимости от варианта
        success_rate = self.success_rate
        waste_percentage = self.waste_percentage
        
        if variant_index is not None and 0 <= variant_index < len(self.variants):
            variant = self.variants[variant_index]
            success_rate = variant.success_rate
            waste_percentage = variant.waste_percentage
        
        # Учитываем успешность и отходы
        effective_output = self.product_quantity * success_rate * (1 - waste_percentage)
        
        return effective_output / cost if cost > 0 else 0.0


