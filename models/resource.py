"""Модель ресурса"""
from dataclasses import dataclass
from typing import Dict


@dataclass
class Resource:
    """Ресурс производства"""
    id: str
    name: str
    unit: str  # единица измерения (кг, л, шт и т.д.)
    quantity: float  # текущее количество
    cost_per_unit: float = 0.0  # стоимость за единицу
    
    def to_dict(self) -> Dict:
        return {
            'id': self.id,
            'name': self.name,
            'unit': self.unit,
            'quantity': self.quantity,
            'cost_per_unit': self.cost_per_unit
        }


@dataclass
class Equipment:
    """Оборудование/техника"""
    id: str
    name: str
    type: str  # тип оборудования
    capacity: float  # производительность (единиц в час)
    available: bool = True  # доступно ли сейчас
    maintenance_time: float = 0.0  # время на обслуживание (часы)
    
    def to_dict(self) -> Dict:
        return {
            'id': self.id,
            'name': self.name,
            'type': self.type,
            'capacity': self.capacity,
            'available': self.available,
            'maintenance_time': self.maintenance_time
        }























