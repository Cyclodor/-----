"""Модель комплексного плана производства"""
from dataclasses import dataclass, field
from typing import List, Dict, Optional
from models.production_plan import ProductionPlan


@dataclass
class ProductionStep:
    """Шаг в комплексном плане"""
    recipe_id: str
    recipe_name: str
    step_number: int
    depends_on: List[int] = field(default_factory=list)  # номера шагов, от которых зависит
    plan: Optional[ProductionPlan] = None
    
    def to_dict(self) -> Dict:
        return {
            'recipe_id': self.recipe_id,
            'recipe_name': self.recipe_name,
            'step_number': self.step_number,
            'depends_on': self.depends_on,
            'plan': self.plan.to_dict() if self.plan else None
        }


@dataclass
class ComplexPlan:
    """Комплексный план производства с цепочками"""
    id: str
    name: str
    description: str
    steps: List[ProductionStep] = field(default_factory=list)
    total_time: float = 0.0
    total_cost: float = 0.0
    total_output: float = 0.0
    final_product: str = ""
    
    def to_dict(self) -> Dict:
        return {
            'id': self.id,
            'name': self.name,
            'description': self.description,
            'steps': [s.to_dict() for s in self.steps],
            'total_time': self.total_time,
            'total_cost': self.total_cost,
            'total_output': self.total_output,
            'final_product': self.final_product
        }






















