"""Модель производственного плана"""
from dataclasses import dataclass, field
from typing import Dict, List
from models.resource import Resource, Equipment


@dataclass
class ProductionPlan:
    """План производства"""
    recipe_id: str
    recipe_name: str
    batches: int  # количество партий
    total_time: float  # общее время производства
    total_cost: float  # общая стоимость
    expected_output: float  # ожидаемый выход продукта
    success_probability: float  # вероятность успеха
    efficiency: float  # эффективность
    
    def to_dict(self) -> Dict:
        return {
            'recipe_id': self.recipe_id,
            'recipe_name': self.recipe_name,
            'batches': self.batches,
            'total_time': self.total_time,
            'total_cost': self.total_cost,
            'expected_output': self.expected_output,
            'success_probability': self.success_probability,
            'efficiency': self.efficiency
        }


@dataclass
class ProductionState:
    """Текущее состояние производства"""
    resources: Dict[str, Resource] = field(default_factory=dict)
    equipment: Dict[str, Equipment] = field(default_factory=dict)
    available_time: float = 0.0  # доступное время в часах
    
    def to_dict(self) -> Dict:
        return {
            'resources': {k: v.to_dict() for k, v in self.resources.items()},
            'equipment': {k: v.to_dict() for k, v in self.equipment.items()},
            'available_time': self.available_time
        }

