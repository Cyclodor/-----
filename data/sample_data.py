"""Примеры данных для тестирования"""
from models.recipe import Recipe, RecipeVariant


def get_sample_recipes() -> list:
    """Возвращает примеры рецептов для разных отраслей с реалистичными пропорциями"""
    
    recipes = [
        # Биохимия - производство этанола
        Recipe(
            id='bio_ethanol_1',
            name='Производство биоэтанола',
            product_name='Биоэтанол',
            product_quantity=1000.0,  # 1000 литров
            product_unit='л',
            required_resources={
                'sugar': 2000.0,  # кг сахара (реалистично: ~2 кг сахара на 1 л этанола)
                'yeast': 50.0,     # кг дрожжей (2.5% от сахара)
                'water': 5000.0    # л воды (соотношение 1:2.5 сахар:вода)
            },
            required_equipment={
                'fermenter': 48.0,   # часы работы ферментера (2 дня брожения)
                'distiller': 24.0    # часы работы дистиллятора (1 день дистилляции)
            },
            production_time=72.0,  # 3 дня общее время
            success_rate=0.85,
            energy_cost=5000.0,
            waste_percentage=0.05,
            description='Производство биоэтанола из сахара путем ферментации и дистилляции. Стандартный процесс для получения топливного этанола.',
            category='биохимия',
            variants=[
                RecipeVariant(
                    name='Экономичный',
                    required_resources={
                        'sugar': 2200.0,  # больше сахара для компенсации
                        'yeast': 40.0,    # меньше дрожжей
                        'water': 5000.0
                    },
                    success_rate=0.75,  # ниже успешность
                    waste_percentage=0.08,
                    production_time_multiplier=1.1  # дольше время
                ),
                RecipeVariant(
                    name='Высококачественный',
                    required_resources={
                        'sugar': 1900.0,  # меньше сахара, но лучше качество
                        'yeast': 60.0,    # больше дрожжей
                        'water': 5000.0
                    },
                    success_rate=0.92,  # выше успешность
                    waste_percentage=0.02,
                    production_time_multiplier=0.95  # быстрее время
                )
            ]
        ),
        
        # Металлургия - производство стали
        Recipe(
            id='steel_1',
            name='Производство стали',
            product_name='Сталь',
            product_quantity=10000.0,  # 10 тонн
            product_unit='кг',
            required_resources={
                'iron_ore': 15000.0,  # кг железной руды (1.5:1 руда:сталь)
                'coal': 5000.0,       # кг угля (0.5:1 уголь:сталь)
                'limestone': 2000.0   # кг известняка (0.2:1 известняк:сталь)
            },
            required_equipment={
                'blast_furnace': 8.0,  # часы работы доменной печи
                'converter': 2.0        # часы работы конвертера
            },
            production_time=10.0,
            success_rate=0.95,
            energy_cost=50000.0,
            waste_percentage=0.02,
            description='Производство стали в доменной печи с использованием железной руды, угля и известняка. Стандартный процесс получения углеродистой стали.',
            category='металлургия',
            variants=[
                RecipeVariant(
                    name='С использованием лома',
                    required_resources={
                        'iron_ore': 8000.0,   # меньше руды
                        'scrap_iron': 7000.0, # добавлен лом
                        'coal': 4000.0,       # меньше угля
                        'limestone': 2000.0
                    },
                    success_rate=0.97,  # выше качество
                    waste_percentage=0.01,
                    production_time_multiplier=0.9  # быстрее
                ),
                RecipeVariant(
                    name='Энергоэффективный',
                    required_resources={
                        'iron_ore': 15000.0,
                        'coal': 4500.0,      # меньше угля
                        'coke': 1000.0,      # добавлен кокс
                        'limestone': 2000.0
                    },
                    success_rate=0.94,
                    waste_percentage=0.02,
                    production_time_multiplier=1.0
                    # Примечание: энергозатраты остаются базовыми из основного рецепта
                )
            ]
        ),
        
        # Химия - производство аммиака (процесс Габера-Боша)
        Recipe(
            id='ammonia_1',
            name='Производство аммиака',
            product_name='Аммиак',
            product_quantity=5000.0,  # 5 тонн
            product_unit='кг',
            required_resources={
                'nitrogen': 4118.0,  # кг азота (реалистично: N2:H2 = 1:3 по массе)
                'hydrogen': 882.0     # кг водорода (точное соотношение для NH3)
            },
            required_equipment={
                'reactor': 12.0,     # часы работы реактора
                'compressor': 12.0   # часы работы компрессора
            },
            production_time=12.0,
            success_rate=0.90,
            energy_cost=30000.0,
            waste_percentage=0.03,
            description='Производство аммиака по процессу Габера-Боша. Реакция синтеза азота и водорода при высоком давлении и температуре.',
            category='химия',
            variants=[
                RecipeVariant(
                    name='Высокое давление',
                    required_resources={
                        'nitrogen': 4118.0,
                        'hydrogen': 882.0
                    },
                    success_rate=0.95,  # выше выход
                    waste_percentage=0.01,
                    production_time_multiplier=0.85  # быстрее реакция
                ),
                RecipeVariant(
                    name='С катализатором',
                    required_resources={
                        'nitrogen': 4118.0,
                        'hydrogen': 882.0,
                        'catalyst': 50.0  # добавлен катализатор
                    },
                    success_rate=0.93,
                    waste_percentage=0.02,
                    production_time_multiplier=0.9
                )
            ]
        ),
        
        # Биохимия - производство биопластика (PLA)
        Recipe(
            id='bioplastic_1',
            name='Производство биопластика (PLA)',
            product_name='Биопластик',
            product_quantity=2000.0,  # 2 тонны
            product_unit='кг',
            required_resources={
                'corn_starch': 3000.0,  # кг кукурузного крахмала (1.5:1)
                'glycerol': 500.0,      # кг глицерина (0.25:1)
                'additives': 100.0      # кг добавок (0.05:1)
            },
            required_equipment={
                'extruder': 6.0,        # часы работы экструдера
                'molder': 4.0           # часы работы формовочной машины
            },
            production_time=10.0,
            success_rate=0.88,
            energy_cost=15000.0,
            waste_percentage=0.04,
            description='Производство полимолочной кислоты (PLA) из кукурузного крахмала. Экологически чистый биопластик для упаковки.',
            category='биохимия',
            variants=[
                RecipeVariant(
                    name='С повышенным содержанием добавок',
                    required_resources={
                        'corn_starch': 2800.0,  # меньше крахмала
                        'glycerol': 500.0,
                        'additives': 200.0      # больше добавок
                    },
                    success_rate=0.90,  # выше качество
                    waste_percentage=0.02,
                    production_time_multiplier=1.0
                )
            ]
        ),
        
        # Металлургия - производство алюминия (электролиз)
        Recipe(
            id='aluminum_1',
            name='Производство алюминия',
            product_name='Алюминий',
            product_quantity=5000.0,  # 5 тонн
            product_unit='кг',
            required_resources={
                'bauxite': 10000.0,   # кг бокситов (2:1 бокситы:алюминий)
                'cryolite': 500.0,    # кг криолита (0.1:1)
                'electricity': 15000.0  # кВт·ч (3 кВт·ч на 1 кг алюминия)
            },
            required_equipment={
                'electrolyzer': 24.0  # часы работы электролизера
            },
            production_time=24.0,
            success_rate=0.92,
            energy_cost=75000.0,
            waste_percentage=0.01,
            description='Производство алюминия методом электролиза расплавленного глинозема в криолите. Энергоемкий процесс.',
            category='металлургия',
            variants=[
                RecipeVariant(
                    name='Энергоэффективный',
                    required_resources={
                        'bauxite': 10000.0,
                        'cryolite': 600.0,     # больше криолита
                        'electricity': 13000.0  # меньше электричества
                    },
                    success_rate=0.90,
                    waste_percentage=0.015,
                    production_time_multiplier=1.1  # дольше
                )
            ]
        ),
        
        # Химия - производство серной кислоты
        Recipe(
            id='sulfuric_acid_1',
            name='Производство серной кислоты',
            product_name='Серная кислота',
            product_quantity=5000.0,  # 5 тонн
            product_unit='л',
            required_resources={
                'sulfur': 1600.0,      # кг серы
                'oxygen': 800.0,       # кг кислорода
                'water': 2600.0,       # л воды
                'catalyst': 10.0       # кг катализатора
            },
            required_equipment={
                'reactor': 8.0,
                'distillation_column': 6.0
            },
            production_time=14.0,
            success_rate=0.93,
            energy_cost=20000.0,
            waste_percentage=0.02,
            description='Производство серной кислоты контактным методом. Окисление диоксида серы до триоксида с последующим растворением в воде.',
            category='химия'
        ),
        
        # Металлургия - производство чугуна
        Recipe(
            id='cast_iron_1',
            name='Производство чугуна',
            product_name='Чугун',
            product_quantity=8000.0,  # 8 тонн
            product_unit='кг',
            required_resources={
                'iron_ore': 12000.0,  # кг железной руды
                'coal': 4000.0,       # кг угля
                'limestone': 1500.0   # кг известняка
            },
            required_equipment={
                'blast_furnace': 6.0  # только доменная печь
            },
            production_time=8.0,
            success_rate=0.96,
            energy_cost=40000.0,
            waste_percentage=0.01,
            description='Производство чугуна в доменной печи. Первичный продукт для дальнейшего производства стали.',
            category='металлургия',
            variants=[
                RecipeVariant(
                    name='С коксом',
                    required_resources={
                        'iron_ore': 12000.0,
                        'coke': 3500.0,      # кокс вместо угля
                        'limestone': 1500.0
                    },
                    success_rate=0.98,  # выше качество
                    waste_percentage=0.005,
                    production_time_multiplier=0.9
                )
            ]
        ),
        
        # Добыча железной руды
        Recipe(
            id='mining_iron_ore',
            name='Добыча железной руды',
            product_name='Железная руда',
            product_quantity=10000.0,  # 10 тонн
            product_unit='кг',
            required_resources={
                'electricity': 500.0,  # кВт·ч для работы оборудования
            },
            required_equipment={
                'mining_drill': 4.0  # часы работы буровой установки
            },
            production_time=4.0,
            success_rate=0.98,
            energy_cost=2500.0,
            waste_percentage=0.01,
            description='Добыча железной руды открытым способом. Базовый ресурс для металлургического производства.',
            category='добыча'
        ),
        
        # Производство железа из руды
        Recipe(
            id='iron_from_ore',
            name='Производство железа из руды',
            product_name='Железо',
            product_quantity=6000.0,  # 6 тонн
            product_unit='кг',
            required_resources={
                'iron_ore': 10000.0,  # кг железной руды
                'coal': 3000.0,       # кг угля
                'limestone': 1000.0   # кг известняка
            },
            required_equipment={
                'blast_furnace': 5.0  # доменная печь
            },
            production_time=6.0,
            success_rate=0.95,
            energy_cost=30000.0,
            waste_percentage=0.02,
            description='Производство железа из железной руды. Промежуточный продукт для производства стали.',
            category='металлургия',
            variants=[
                RecipeVariant(
                    name='Прямое восстановление',
                    required_resources={
                        'iron_ore': 9500.0,
                        'natural_gas': 2000.0,  # м³ природного газа
                        'limestone': 1000.0
                    },
                    success_rate=0.97,
                    waste_percentage=0.01,
                    production_time_multiplier=0.85
                )
            ]
        ),
        
        # Производство стали из железа (обновленный рецепт)
        Recipe(
            id='steel_from_iron',
            name='Производство стали из железа',
            product_name='Сталь',
            product_quantity=10000.0,  # 10 тонн
            product_unit='кг',
            required_resources={
                'iron': 8500.0,       # кг железа (можно использовать чугун или железо)
                'coal': 2000.0,       # кг угля
                'limestone': 1000.0   # кг известняка
            },
            required_equipment={
                'converter': 3.0,     # конвертер
                'blast_furnace': 2.0  # доменная печь для предварительной обработки
            },
            production_time=5.0,
            success_rate=0.96,
            energy_cost=35000.0,
            waste_percentage=0.015,
            description='Производство стали из железа или чугуна. Более эффективный процесс чем из руды напрямую.',
            category='металлургия'
        ),
        
        # Добыча угля
        Recipe(
            id='mining_coal',
            name='Добыча угля',
            product_name='Уголь',
            product_quantity=5000.0,  # 5 тонн
            product_unit='кг',
            required_resources={
                'electricity': 300.0,  # кВт·ч
            },
            required_equipment={
                'mining_drill': 3.0
            },
            production_time=3.0,
            success_rate=0.99,
            energy_cost=1500.0,
            waste_percentage=0.005,
            description='Добыча угля открытым или подземным способом. Топливо для металлургических процессов.',
            category='добыча'
        ),
        
        # Добыча известняка
        Recipe(
            id='mining_limestone',
            name='Добыча известняка',
            product_name='Известняк',
            product_quantity=3000.0,  # 3 тонны
            product_unit='кг',
            required_resources={
                'electricity': 200.0,  # кВт·ч
            },
            required_equipment={
                'mining_drill': 2.0
            },
            production_time=2.0,
            success_rate=0.99,
            energy_cost=1000.0,
            waste_percentage=0.005,
            description='Добыча известняка. Флюс для металлургических процессов.',
            category='добыча'
        ),
        
        # Производство кокса из угля
        Recipe(
            id='coke_from_coal',
            name='Производство кокса',
            product_name='Кокс',
            product_quantity=3500.0,  # 3.5 тонны
            product_unit='кг',
            required_resources={
                'coal': 5000.0,       # кг угля
                'electricity': 800.0  # кВт·ч
            },
            required_equipment={
                'coke_oven': 6.0     # коксовая печь
            },
            production_time=6.0,
            success_rate=0.95,
            energy_cost=4000.0,
            waste_percentage=0.03,
            description='Производство кокса из угля путем коксования. Высококачественное топливо для металлургии.',
            category='металлургия'
        ),
        
        # Добыча бокситов
        Recipe(
            id='mining_bauxite',
            name='Добыча бокситов',
            product_name='Бокситы',
            product_quantity=5000.0,  # 5 тонн
            product_unit='кг',
            required_resources={
                'electricity': 400.0,  # кВт·ч
            },
            required_equipment={
                'mining_drill': 3.5
            },
            production_time=3.5,
            success_rate=0.97,
            energy_cost=2000.0,
            waste_percentage=0.01,
            description='Добыча бокситов. Сырье для производства алюминия.',
            category='добыча'
        ),
        
        # Производство глинозема из бокситов
        Recipe(
            id='alumina_from_bauxite',
            name='Производство глинозема',
            product_name='Глинозем',
            product_quantity=2500.0,  # 2.5 тонны
            product_unit='кг',
            required_resources={
                'bauxite': 5000.0,    # кг бокситов
                'sulfuric_acid': 500.0,  # л серной кислоты
                'electricity': 1000.0  # кВт·ч
            },
            required_equipment={
                'reactor': 8.0,       # химический реактор
                'crystallizer': 4.0   # кристаллизатор
            },
            production_time=12.0,
            success_rate=0.92,
            energy_cost=8000.0,
            waste_percentage=0.05,
            description='Производство глинозема (оксида алюминия) из бокситов. Промежуточный продукт для электролиза.',
            category='металлургия'
        ),
        
        # Производство алюминия из глинозема (обновленный)
        Recipe(
            id='aluminum_from_alumina',
            name='Производство алюминия из глинозема',
            product_name='Алюминий',
            product_quantity=5000.0,  # 5 тонн
            product_unit='кг',
            required_resources={
                'alumina': 9500.0,    # кг глинозема (около 1.9:1)
                'cryolite': 500.0,    # кг криолита
                'electricity': 14000.0  # кВт·ч (меньше чем из бокситов напрямую)
            },
            required_equipment={
                'electrolyzer': 20.0  # электролизер
            },
            production_time=20.0,
            success_rate=0.94,
            energy_cost=70000.0,
            waste_percentage=0.01,
            description='Производство алюминия электролизом глинозема. Более эффективный процесс чем из бокситов напрямую.',
            category='металлургия'
        )
    ]
    
    return recipes
