"""Каталог доступных ресурсов и оборудования"""
from typing import List, Dict


def get_available_resources() -> List[Dict]:
    """Возвращает список доступных ресурсов"""
    return [
        # Биохимические ресурсы
        {'id': 'sugar', 'name': 'Сахар', 'unit': 'кг', 'category': 'биохимия', 'default_cost': 50},
        {'id': 'yeast', 'name': 'Дрожжи', 'unit': 'кг', 'category': 'биохимия', 'default_cost': 200},
        {'id': 'water', 'name': 'Вода', 'unit': 'л', 'category': 'биохимия', 'default_cost': 1},
        {'id': 'corn_starch', 'name': 'Кукурузный крахмал', 'unit': 'кг', 'category': 'биохимия', 'default_cost': 40},
        {'id': 'glycerol', 'name': 'Глицерин', 'unit': 'кг', 'category': 'биохимия', 'default_cost': 100},
        {'id': 'additives', 'name': 'Добавки', 'unit': 'кг', 'category': 'биохимия', 'default_cost': 300},
        
        # Металлургические ресурсы
        {'id': 'iron_ore', 'name': 'Железная руда', 'unit': 'кг', 'category': 'металлургия', 'default_cost': 15},
        {'id': 'coal', 'name': 'Уголь', 'unit': 'кг', 'category': 'металлургия', 'default_cost': 20},
        {'id': 'limestone', 'name': 'Известняк', 'unit': 'кг', 'category': 'металлургия', 'default_cost': 10},
        {'id': 'bauxite', 'name': 'Бокситы', 'unit': 'кг', 'category': 'металлургия', 'default_cost': 25},
        {'id': 'cryolite', 'name': 'Криолит', 'unit': 'кг', 'category': 'металлургия', 'default_cost': 500},
        {'id': 'coke', 'name': 'Кокс', 'unit': 'кг', 'category': 'металлургия', 'default_cost': 30},
        {'id': 'scrap_iron', 'name': 'Лом железа', 'unit': 'кг', 'category': 'металлургия', 'default_cost': 12},
        
        # Химические ресурсы
        {'id': 'nitrogen', 'name': 'Азот', 'unit': 'кг', 'category': 'химия', 'default_cost': 50},
        {'id': 'hydrogen', 'name': 'Водород', 'unit': 'кг', 'category': 'химия', 'default_cost': 100},
        {'id': 'oxygen', 'name': 'Кислород', 'unit': 'кг', 'category': 'химия', 'default_cost': 40},
        {'id': 'sulfur', 'name': 'Сера', 'unit': 'кг', 'category': 'химия', 'default_cost': 30},
        {'id': 'air', 'name': 'Воздух', 'unit': 'м³', 'category': 'химия', 'default_cost': 1},
        {'id': 'sulfuric_acid', 'name': 'Серная кислота', 'unit': 'л', 'category': 'химия', 'default_cost': 80},
        {'id': 'ammonia', 'name': 'Аммиак', 'unit': 'кг', 'category': 'химия', 'default_cost': 60},
        
        # Энергетические ресурсы
        {'id': 'electricity', 'name': 'Электричество', 'unit': 'кВт·ч', 'category': 'энергия', 'default_cost': 5},
        {'id': 'natural_gas', 'name': 'Природный газ', 'unit': 'м³', 'category': 'энергия', 'default_cost': 8},
        
        # Прочие
        {'id': 'catalyst', 'name': 'Катализатор', 'unit': 'кг', 'category': 'общее', 'default_cost': 1000},
        {'id': 'iron', 'name': 'Железо', 'unit': 'кг', 'category': 'металлургия', 'default_cost': 25},
        {'id': 'alumina', 'name': 'Глинозем', 'unit': 'кг', 'category': 'металлургия', 'default_cost': 40},
    ]


def get_available_equipment() -> List[Dict]:
    """Возвращает список доступного оборудования"""
    return [
        # Биохимическое оборудование
        {'id': 'fermenter', 'name': 'Ферментер', 'type': 'fermenter', 'category': 'биохимия', 'capacity': 1000},
        {'id': 'distiller', 'name': 'Дистиллятор', 'type': 'distiller', 'category': 'биохимия', 'capacity': 500},
        {'id': 'bioreactor', 'name': 'Биореактор', 'type': 'reactor', 'category': 'биохимия', 'capacity': 2000},
        {'id': 'extruder', 'name': 'Экструдер', 'type': 'extruder', 'category': 'биохимия', 'capacity': 300},
        {'id': 'molder', 'name': 'Формовочная машина', 'type': 'molder', 'category': 'биохимия', 'capacity': 200},
        
        # Металлургическое оборудование
        {'id': 'blast_furnace', 'name': 'Доменная печь', 'type': 'furnace', 'category': 'металлургия', 'capacity': 10000},
        {'id': 'converter', 'name': 'Конвертер', 'type': 'converter', 'category': 'металлургия', 'capacity': 5000},
        {'id': 'electrolyzer', 'name': 'Электролизер', 'type': 'electrolyzer', 'category': 'металлургия', 'capacity': 2000},
        {'id': 'rolling_mill', 'name': 'Прокатный стан', 'type': 'mill', 'category': 'металлургия', 'capacity': 8000},
        
        # Химическое оборудование
        {'id': 'reactor', 'name': 'Химический реактор', 'type': 'reactor', 'category': 'химия', 'capacity': 1000},
        {'id': 'compressor', 'name': 'Компрессор', 'type': 'compressor', 'category': 'химия', 'capacity': 500},
        {'id': 'distillation_column', 'name': 'Ректификационная колонна', 'type': 'distiller', 'category': 'химия', 'capacity': 800},
        {'id': 'crystallizer', 'name': 'Кристаллизатор', 'type': 'crystallizer', 'category': 'химия', 'capacity': 600},
        
        # Общее оборудование
        {'id': 'mixer', 'name': 'Смеситель', 'type': 'mixer', 'category': 'общее', 'capacity': 500},
        {'id': 'heater', 'name': 'Нагреватель', 'type': 'heater', 'category': 'общее', 'capacity': 1000},
        {'id': 'cooler', 'name': 'Охладитель', 'type': 'cooler', 'category': 'общее', 'capacity': 1000},
        
        # Добывающее оборудование
        {'id': 'mining_drill', 'name': 'Буровая установка', 'type': 'mining', 'category': 'добыча', 'capacity': 2000},
        {'id': 'coke_oven', 'name': 'Коксовая печь', 'type': 'furnace', 'category': 'металлургия', 'capacity': 1000},
    ]


def get_resource_by_id(resource_id: str) -> Dict:
    """Получить ресурс по ID"""
    for resource in get_available_resources():
        if resource['id'] == resource_id:
            return resource
    return None


def get_equipment_by_id(equipment_id: str) -> Dict:
    """Получить оборудование по ID"""
    for equipment in get_available_equipment():
        if equipment['id'] == equipment_id:
            return equipment
    return None

