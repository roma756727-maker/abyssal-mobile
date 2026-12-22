export const SAVE_KEY = 'abyssal_4547_save_v1';
export const SETTINGS_KEY = 'abyssal_4547_settings_v1';

export const HOTBAR = ['knife', 'scanner', 'builder', 'seaglide', 'laser_cutter', 'repair_tool'];

export const ITEMS = {
  titanium: { name: 'Титан', cat: 'resource', color: '#b8c7d4', desc: 'Прочный лёгкий металл. Основа корпусов, инструментов и базовых модулей.', icon: 'ingot' },
  copper: { name: 'Медная руда', cat: 'resource', color: '#e58b4a', desc: 'Проводник. Нужна для батарей, микросхем и энергетических систем.', icon: 'ore' },
  quartz: { name: 'Кварц', cat: 'resource', color: '#d7f6ff', desc: 'Чистые кристаллы кремния для оптики, стекла и вычислительных чипов.', icon: 'crystal' },
  salt: { name: 'Соль', cat: 'resource', color: '#eef6f7', desc: 'Кристаллы соли. Используются для опреснения воды и консервантов.', icon: 'salt' },
  silver: { name: 'Серебро', cat: 'resource', color: '#e5edf5', desc: 'Проводник высокой чистоты для электроники и аккумуляторов.', icon: 'ore' },
  gold: { name: 'Золото', cat: 'resource', color: '#ffd65a', desc: 'Коррозионностойкий металл для высокоточных соединений.', icon: 'ore' },
  lead: { name: 'Свинец', cat: 'resource', color: '#8d97a8', desc: 'Тяжёлый балласт и радиационная защита.', icon: 'ingot' },
  lithium: { name: 'Литий', cat: 'resource', color: '#d59be8', desc: 'Редкий элемент глубоких пород. Основа высокоёмких батарей.', icon: 'crystal' },
  diamond: { name: 'Алмаз', cat: 'resource', color: '#9ff5ff', desc: 'Сверхтвёрдый кристалл из глубинных пещер. Для режущих инструментов.', icon: 'diamond' },
  kyanite: { name: 'Кианит', cat: 'resource', color: '#4d9dff', desc: 'Термостойкий кристалл из зон вулканической активности.', icon: 'crystal' },
  ion_crystal: { name: 'Ионное ядро', cat: 'alien', color: '#54ffe1', desc: 'Самоподдерживающийся источник энергии Древних. Необходим для ракеты «Нептун».', icon: 'ion' },

  creepvine: { name: 'Образец водоросли', cat: 'organic', color: '#7fd44b', desc: 'Гибкие волокна лесных водорослей. Источник силикона и биомассы.', icon: 'kelp' },
  coral_sample: { name: 'Образец коралла', cat: 'organic', color: '#ff7f9d', desc: 'Кальциевые полипы с антисептическими свойствами. Для фильтров воды.', icon: 'coral' },
  acid_mushroom: { name: 'Кислотный гриб', cat: 'organic', color: '#b45cff', desc: 'Выделяет едкие споры. Химическое сырьё для аккумуляторов.', icon: 'mushroom' },
  blood_oil: { name: 'Красное масло', cat: 'organic', color: '#ff3d5e', desc: 'Концентрированное масло кровавых водорослей из глубокого каньона.', icon: 'drop' },
  fiber_mesh: { name: 'Волоконная сетка', cat: 'material', color: '#a6dc7a', desc: 'Прочное плетёное полотно из водорослей. Основа скафандров и фильтров.', icon: 'mesh' },
  silicone: { name: 'Силиконовый каучук', cat: 'material', color: '#f0a4c8', desc: 'Эластичный герметик для ласт, уплотнителей и шлангов.', icon: 'gel' },
  lubricant: { name: 'Биолубрикант', cat: 'material', color: '#c5f56a', desc: 'Смазка для винтов и турбин малых аппаратов.', icon: 'drop' },
  titanium_ingot: { name: 'Титановый слиток', cat: 'material', color: '#d2e1ec', desc: 'Спрессованный блок чистого титана. Конструкционный материал.', icon: 'ingot' },
  plasteel: { name: 'Пласталь', cat: 'material', color: '#b3d4e8', desc: 'Сверхпрочный композит для глубоководных корпусов.', icon: 'ingot' },
  battery: { name: 'Батарея', cat: 'material', color: '#7ee8ff', desc: 'Энергоячейка для портативных приборов и систем.', icon: 'battery' },
  computer_chip: { name: 'Вычислительный чип', cat: 'material', color: '#69ffd0', desc: 'Микропроцессорная сборка для навигации и автоматики.', icon: 'chip' },
  advanced_wiring: { name: 'Проводка повышенной мощности', cat: 'material', color: '#ffb347', desc: 'Многожильный кабельный жгут с серебряной оплёткой.', icon: 'wire' },

  peeper: { name: 'Окоед (сырой)', cat: 'food', color: '#5cc8ff', food: 14, water: -6, desc: 'Крупноглазая рыбка мелководья. Можно съесть сырым или пожарить.', icon: 'fish' },
  bladderfish: { name: 'Пузырёк (сырой)', cat: 'food', color: '#a7f3ff', food: 6, water: 18, desc: 'Рыба с газовым мешком. Сырая даёт немного влаги.', icon: 'fish' },
  cooked_peeper: { name: 'Жареный окоед', cat: 'food', color: '#ffb469', food: 36, water: 2, desc: 'Питательный и ароматный. Восстанавливает 36 ед. сытости.', icon: 'fish' },
  cooked_hoop: { name: 'Жареный скат-виток', cat: 'food', color: '#ffcf70', food: 32, water: 3, desc: 'Мягкое белое мясо. Восстанавливает 32 ед. сытости.', icon: 'fish' },
  filtered_water: { name: 'Фильтрованная вода', cat: 'food', color: '#67dcff', food: 2, water: 42, desc: 'Чистая питьевая вода. Восстанавливает 42 ед. воды.', icon: 'water' },
  nutrient_block: { name: 'Пищевой блок', cat: 'food', color: '#e6d4a2', food: 30, water: 5, desc: 'Сухпаёк из спасательной капсулы.', icon: 'pack' },
  medkit: { name: 'Аптечка первой помощи', cat: 'food', color: '#ff6b78', heal: 50, desc: 'Герметичный медпакет. Мгновенно восстанавливает 50 ед. здоровья.', icon: 'medkit' },

  knife: { name: 'Выживательный нож', cat: 'tool', color: '#d9f4ff', desc: 'Инструмент для сбора растений, защиты и добычи пищи. [ЛКМ]', icon: 'knife' },
  scanner: { name: 'Сканер', cat: 'tool', color: '#5ef2ff', desc: 'Сканирует флору, фауну и технологии, расшифровывая чертежи. Удерживайте [ПКМ] или [R].', icon: 'scanner' },
  builder: { name: 'Строитель среды', cat: 'tool', color: '#7dffb3', desc: 'Модульный сборщик подводных баз, маяков и ракеты. [B] — меню строительства.', icon: 'builder' },
  seaglide: { name: 'Сиглайд', cat: 'tool', color: '#ffd166', desc: 'Ручной подводный буксировщик с сонаром. Скорость ×2.4, фара и эхолот.', icon: 'seaglide' },
  laser_cutter: { name: 'Лазерный резак', cat: 'tool', color: '#ff6a4d', desc: 'Режет металлические преграды на обломках и вскрывает сейфы.', icon: 'cutter' },
  repair_tool: { name: 'Ремонтный инструмент', cat: 'tool', color: '#ffe066', desc: 'Восстанавливает корпус «Нереиды», радио и оборудование. [ЛКМ] по цели.', icon: 'repair' },
  beacon_item: { name: 'Портативный маяк', cat: 'tool', color: '#ff8f3d', desc: 'Устанавливает GPS-маяк с меткой на компасе и карте.', icon: 'beacon' },

  fins: { name: 'Ласты «Стремитель»', cat: 'equip', color: '#78e6d8', equip: 'fins', desc: 'Скорость плавания +35%. Устанавливаются автоматически.', icon: 'fins' },
  tank_high: { name: 'Кислородный баллон XL', cat: 'equip', color: '#c9f3ff', equip: 'tank_high', desc: 'Увеличивает запас кислорода с 45 до 95 секунд.', icon: 'tank' },
  tank_ultra: { name: 'Баллон глубоководный U-180', cat: 'equip', color: '#9ad7ff', equip: 'tank_ultra', desc: 'Запас кислорода 180 секунд (требуется баллон XL).', icon: 'tank' },
  rebreather: { name: 'Ребризер', cat: 'equip', color: '#a7b8ff', equip: 'rebreather', desc: 'Замкнутый контур дыхания: расход кислорода снижен на 40%.', icon: 'rebreather' },
  fiber_suit: { name: 'Теплоизоляционный костюм', cat: 'equip', color: '#86d1b5', equip: 'fiber_suit', desc: 'Сохраняет тепло и уменьшает холодовое истощение на глубине.', icon: 'suit' },
  rad_suit: { name: 'Радиационный скафандр', cat: 'equip', color: '#e8d86a', equip: 'rad_suit', desc: 'Полная защита от радиации в зоне обломков «Одиссея».', icon: 'rad' },
  dive_suit: { name: 'Усиленный скафандр', cat: 'equip', color: '#c5e5ff', equip: 'dive_suit', desc: 'Защита от высокого давления и части урона хищников.', icon: 'suit' },
  swim_chip: { name: 'Гидродинамический имплант', cat: 'equip', color: '#7cf7e8', equip: 'swim_chip', desc: 'Снижает расход кислорода при рывке и повышает манёвренность.', icon: 'chip' },

  seamoth: { name: 'Подводный аппарат «Нереида»', cat: 'vehicle', color: '#ff8b38', desc: 'Одноместная субмарина с фарами, кислородной подпиткой и солнечной подзарядкой. Глубина до 300 м.', icon: 'submarine' },
  seamoth_mk2: { name: 'Модуль глубины «Нереида» MK2', cat: 'upgrade', color: '#63d6ff', desc: 'Повышает предельную глубину «Нереиды» с 300 до 800 м и укрепляет обшивку.', icon: 'depth' },
  seamoth_sonar: { name: 'Сонар «Нереиды»', cat: 'upgrade', color: '#7affd4', desc: 'Активная эхолокация: рельеф, ресурсы и хищники на приборной панели.', icon: 'radar' },
  seamoth_shield: { name: 'Периметр защиты «Нереиды»', cat: 'upgrade', color: '#9affff', desc: 'Ударный разряд отпугивает хищников. Клавиша [F] внутри аппарата.', icon: 'shield' },
};

export const CATEGORIES = [
  { id: 'tools', name: 'Инструменты' },
  { id: 'equip', name: 'Оборудование' },
  { id: 'food', name: 'Пища и вода' },
  { id: 'materials', name: 'Материалы' },
  { id: 'vehicles', name: 'Транспорт' },
];

export const RECIPES = [
  { id: 'knife2', out: 'knife', qty: 1, cat: 'tools', cost: { titanium: 1, silicone: 1 } },
  { id: 'scanner_craft', out: 'scanner', qty: 1, cat: 'tools', cost: { titanium: 1, battery: 1 } },
  { id: 'builder', out: 'builder', qty: 1, cat: 'tools', cost: { titanium: 2, copper: 1, silicone: 1 } },
  { id: 'beacon_item', out: 'beacon_item', qty: 2, cat: 'tools', cost: { titanium: 1, copper: 1 } },
  { id: 'seaglide', out: 'seaglide', qty: 1, cat: 'tools', cost: { lubricant: 1, battery: 1, titanium: 2, copper: 1 } },
  { id: 'laser_cutter', out: 'laser_cutter', qty: 1, cat: 'tools', cost: { battery: 1, titanium: 2, diamond: 1 }, blueprint: 'laser_cutter' },
  { id: 'repair_tool', out: 'repair_tool', qty: 1, cat: 'tools', cost: { silicone: 1, titanium: 1, cave_sulfur: 0 } },

  { id: 'fins', out: 'fins', qty: 1, cat: 'equip', cost: { silicone: 1, titanium: 1 } },
  { id: 'tank_high', out: 'tank_high', qty: 1, cat: 'equip', cost: { titanium: 3, silver: 1 } },
  { id: 'tank_ultra', out: 'tank_ultra', qty: 1, cat: 'equip', cost: { titanium_ingot: 1, silver: 2, lithium: 1 } },
  { id: 'rebreather', out: 'rebreather', qty: 1, cat: 'equip', cost: { fiber_mesh: 1, copper: 1, coral_sample: 1 } },
  { id: 'fiber_suit', out: 'fiber_suit', qty: 1, cat: 'equip', cost: { fiber_mesh: 2 } },
  { id: 'rad_suit', out: 'rad_suit', qty: 1, cat: 'equip', cost: { fiber_mesh: 2, lead: 2, silicone: 1 } },
  { id: 'dive_suit', out: 'dive_suit', qty: 1, cat: 'equip', cost: { fiber_mesh: 2, titanium_ingot: 1, diamond: 1 } },
  { id: 'swim_chip', out: 'swim_chip', qty: 1, cat: 'equip', cost: { computer_chip: 1, coral_sample: 2 } },

  { id: 'cooked_peeper', out: 'cooked_peeper', qty: 1, cat: 'food', cost: { peeper: 1 } },
  { id: 'cooked_hoop', out: 'cooked_hoop', qty: 1, cat: 'food', cost: { bladderfish: 1 } },
  { id: 'filtered_water', out: 'filtered_water', qty: 2, cat: 'food', cost: { coral_sample: 1, salt: 1 } },
  { id: 'nutrient_block', out: 'nutrient_block', qty: 2, cat: 'food', cost: { creepvine: 1, peeper: 1 } },
  { id: 'medkit', out: 'medkit', qty: 1, cat: 'food', cost: { coral_sample: 2, acid_mushroom: 1 } },

  { id: 'fiber_mesh', out: 'fiber_mesh', qty: 1, cat: 'materials', cost: { creepvine: 2 } },
  { id: 'silicone', out: 'silicone', qty: 1, cat: 'materials', cost: { creepvine: 1 } },
  { id: 'lubricant', out: 'lubricant', qty: 1, cat: 'materials', cost: { coral_sample: 1, creepvine: 1 } },
  { id: 'battery', out: 'battery', qty: 1, cat: 'materials', cost: { acid_mushroom: 2, copper: 1 } },
  { id: 'computer_chip', out: 'computer_chip', qty: 1, cat: 'materials', cost: { copper: 2, quartz: 2, silver: 1 } },
  { id: 'advanced_wiring', out: 'advanced_wiring', qty: 1, cat: 'materials', cost: { copper: 3, silver: 1 } },
  { id: 'titanium_ingot', out: 'titanium_ingot', qty: 1, cat: 'materials', cost: { titanium: 10 } },
  { id: 'plasteel', out: 'plasteel', qty: 1, cat: 'materials', cost: { titanium_ingot: 1, lithium: 2 } },

  { id: 'seamoth', out: 'seamoth', qty: 1, cat: 'vehicles', cost: { titanium_ingot: 1, lubricant: 1, battery: 1, copper: 2, quartz: 2 }, blueprint: 'seamoth', special: 'seamoth' },
  { id: 'seamoth_mk2', out: 'seamoth_mk2', qty: 1, cat: 'vehicles', cost: { plasteel: 1, lithium: 2, computer_chip: 1 }, blueprint: 'seamoth', special: 'seamoth_upgrade' },
  { id: 'seamoth_sonar', out: 'seamoth_sonar', qty: 1, cat: 'vehicles', cost: { copper: 2, quartz: 2, computer_chip: 1 }, blueprint: 'seamoth', special: 'seamoth_upgrade' },
  { id: 'seamoth_shield', out: 'seamoth_shield', qty: 1, cat: 'vehicles', cost: { battery: 2, silver: 1, lithium: 1 }, blueprint: 'seamoth', special: 'seamoth_upgrade' },
];
// Fix repair_tool cost cleanly (no zero keys)
RECIPES.find(r => r.id === 'repair_tool').cost = { silicone: 1, titanium: 1, copper: 1 };

export const BUILDS = [
  { id: 'hab_main', name: 'Основной отсек', cost: { titanium: 4, quartz: 2 }, radius: 6.4, kind: 'habitat', desc: 'Герметичный жилой модуль. Внутри восстанавливается кислород. Соединяется с соседними отсеками.' },
  { id: 'hab_glass', name: 'Купол-оранжерея', cost: { titanium: 3, quartz: 3, creepvine: 1 }, radius: 6.2, kind: 'habitat', desc: 'Панорамный стеклянный купол с кислородной зоной и подсветкой.' },
  { id: 'airlock', name: 'Шлюзовой модуль', cost: { titanium: 2, silicone: 1 }, radius: 4.6, kind: 'habitat', desc: 'Герметизирует сеть базы. База с шлюзом снабжает воздухом в радиусе всех помещений.' },
  { id: 'solar', name: 'Солнечная панель', cost: { titanium: 2, quartz: 1, copper: 1 }, radius: 3.5, kind: 'power', desc: 'Подзаряжает базу и припаркованную «Нереиду» на малой глубине.' },
  { id: 'fabricator', name: 'Фабрикатор базы', cost: { titanium: 2, silver: 1, copper: 1 }, radius: 2.5, kind: 'station', action: 'craft', desc: 'Станция синтеза. [E] рядом открывает меню крафта.' },
  { id: 'medstation', name: 'Медицинский пост', cost: { titanium: 1, quartz: 1, coral_sample: 2 }, radius: 5.5, kind: 'station', action: 'heal', desc: 'Автоматически лечит владельца внутри базы и позволяет взять аптечку раз в 90 сек.' },
  { id: 'storage', name: 'Модуль хранения', cost: { titanium: 2 }, radius: 2.5, kind: 'station', action: 'inventory', desc: 'Стенной шкаф и контейнеры. [E] открывает инвентарь.' },
  { id: 'beacon', name: 'Навигационный маяк', cost: { titanium: 1, copper: 1 }, radius: 2, kind: 'beacon', desc: 'Светящийся маяк с именной меткой на компасе и голографической карте.' },
];

export const ROCKET_STAGES = [
  { id: 'platform', name: 'Ступень I — Плавучая стартовая платформа', cost: { titanium_ingot: 2, lead: 2, computer_chip: 1 }, desc: 'Стабилизирующая платформа и направляющая шахта.' },
  { id: 'hull', name: 'Ступень II — Корпус ракеты «Нептун»', cost: { titanium_ingot: 2, plasteel: 2, silicone: 2 }, desc: 'Многослойный тепло- и вакуумостойкий корпус с капсулой пилота.' },
  { id: 'engine', name: 'Ступень III — Ионный двигатель', cost: { ion_crystal: 1, advanced_wiring: 2, lithium: 2 }, desc: 'Силовая установка на основе технологии Древних.' },
];

export const BIOMES = {
  shallows: { name: 'Мелководье Кораллового сада', short: 'Мелководье', fog: 0x0d8aa6, near: 9, far: 112, danger: 'Низкая опасность', temp: 24 },
  kelp: { name: 'Водорослевый лес', short: 'Лес водорослей', fog: 0x0c6c78, near: 9, far: 110, danger: 'Хищники: сталкеры', temp: 19 },
  mushroom: { name: 'Лес гигантских грибов', short: 'Грибной лес', fog: 0x0b4b6c, near: 9, far: 105, danger: 'Умеренная опасность', temp: 14 },
  trench: { name: 'Кровавый каньон', short: 'Кровавый каньон', fog: 0x113858, near: 8, far: 85, danger: 'Высокое давление и хищники', temp: 8 },
  vents: { name: 'Термальный разлом', short: 'Термальный разлом', fog: 0x12243d, near: 7, far: 80, danger: 'Высокая температура и левиафаны', temp: 42 },
  ruins: { name: 'Обитель Древних', short: 'Обитель Древних', fog: 0x0b2b4e, near: 12, far: 105, danger: 'Чужая техногенная зона', temp: 11 },
  wreck: { name: 'Зона крушения «Одиссея»', short: 'Обломки «Одиссея»', fog: 0x115e70, near: 12, far: 115, danger: 'Радиация и обломки', temp: 21 },
  void: { name: 'Край пустоты', short: 'Пустота', fog: 0x04152e, near: 5, far: 55, danger: 'Смертельная опасность. Левиафаны', temp: 3 },
};

export const DATABANK = {
  peeper: { title: 'Окоед (Vocatus oculus)', category: 'fauna', icon: 'peeper', text: 'Небольшая стайная рыба с развитой бинокулярной зрительной системой. Хвостовой плавник прозрачен и светится в ультрафиолете. Питание: высокое содержание белка после термообработки.' },
  bladderfish: { title: 'Пузырёк (Vesica natans)', category: 'fauna', icon: 'bladderfish', text: 'Использует газовый пузырь для регулировки плавучести. Пузырь фильтрует воду сквозь микроскопические мембраны — переработка даёт безопасную питьевую воду.' },
  stalker: { title: 'Сталкер (Serrula silva)', category: 'fauna', icon: 'stalker', text: 'Агрессивный хищник водорослевых лесов длиной до 5 метров. Охотится стаями, реагирует на быстрое движение. Известны случаи сбора блестящих предметов в логовах. Скальпель КПК рекомендует держать дистанцию или использовать сиглайд.' },
  jellyfish: { title: 'Медуза-фонарь (Lumen umbra)', category: 'fauna', icon: 'jellyfish', text: 'Биолюминесцентный агрегатный организм глубин. Колокол синтезирует электрический разряд при контакте с чужеродной поверхностью. Не рекомендуется касаться голыми руками.' },
  gasopod: { title: 'Газовый скиталец (Crura aer)', category: 'fauna', icon: 'gasopod', text: 'Медлительный фильтратор с тремя кислородными придатками. При угрозе выпускает плотное облако взвеси, временно скрывающее его от хищников.' },
  reefback: { title: 'Рифоспин (Titanus dorsum)', category: 'fauna', icon: 'reefback', text: 'Добродушный гигант длиной около 30 метров. Его панцирь покрыт симбиотическими кораллами, моллюсками и светящимися колониями. Низкочастотные песни рифоспинов слышны за километры.' },
  leviathan: { title: 'Призрак бездны (Specter abyssi)', category: 'fauna', icon: 'leviathan', text: 'Сверххищник апелягических пустот. Длина превышает 45 метров. Биолюминесцентные органы по бокам тела служат для эхолокации в полной темноте. КПК настоятельно рекомендует избегать контакта.' },
  kelp: { title: 'Вьюнковая водоросль', category: 'flora', icon: 'kelp', text: 'Быстрорастущая водоросль, формирующая густые подводные леса. Содержит природные полимеры — основу силиконового каучука и волоконной сетки.' },
  coral_tube: { title: 'Трубчатый коралл', category: 'flora', icon: 'coral', text: 'Колониальный организм с высокой фильтрующей способностью. Экстракт полипов нейтрализует микроорганизмы — применяется для получения чистой воды.' },
  mushroom: { title: 'Гигантский люминесцентный гриб', category: 'flora', icon: 'mushroom', text: 'Крупнейший из известных наземно-подводных базидиомицетов. Вместо фотосинтеза использует хемосинтез минералов глубинной коры, светясь за счёт биохимических реакций шапки.' },
  seamoth_fragment: { title: 'Фрагмент субмарины «Нереида»', category: 'tech', icon: 'fragment', text: 'Обломки корпуса одноместного подводного аппарата частного класса. Сканирование позволяет восстановить чертежи. Для полной сборки схемы требуется 2 сканирования.' },
  odyssey_tech: { title: 'Технологический сейф «Одиссея»', category: 'tech', icon: 'databox', text: 'Защищённый бокс с резервной копией промышленных чертежей экспедиции: лазерный резак, компоненты радиационной защиты и глубоководные сплавы.' },
  precursor: { title: 'Архитектура Древних', category: 'alien', icon: 'alien', text: 'Монолитные конструкции возрастом не менее 1000 лет. Несмотря на глубину и давление, энергетическая сеть активна. Источником энергии служат самоподдерживающиеся ионные кристаллы. Сигналы этой сети, вероятно, вызвали отказ гравитационных двигателей «Одиссея».' },
};

export const OBJECTIVES = [
  { id: 'start', title: 'Осмотреться и обеспечить безопасность', desc: 'Нырните к дну мелководья. Соберите 4 титана и 1 медь (метки [E] на руды), затем нажмите [Tab] → Крафт: батарею, силикон или нож.' },
  { id: 'gear', title: 'Изготовить снаряжение для глубины', desc: 'Скрафтите Строитель среды или Сиглайд. Для строительства базы потребуется Строитель среды [B].' },
  { id: 'seamoth', title: 'Восстановить чертежи «Нереиды»', desc: 'Найдите 2 оранжевых Фрагмента «Нереиды» в водорослевом лесу (метки на компасе) и отсканируйте их сканером [2 → ПКМ]. Или откройте сейф у «Одиссея».' },
  { id: 'base', title: 'Построить первую подводную базу', desc: 'Откройте Строитель среды (слот [3], клавиша [B]) и установите Основной отсек и Шлюз. Внутри восстанавливается кислород.' },
  { id: 'odyssey', title: 'Исследовать крушение «Одиссея»', desc: 'Отправляйтесь на северо-запад к дымящемуся кораблю (метка ОД на компасе). Внимание: зона радиации — изготовьте костюм или поторопитесь. Отсканируйте технологический сейф и вскройте обшивку лазерным резаком.' },
  { id: 'alien', title: 'Найти источник сигнала Древних', desc: 'Координаты сети Древних открыты: юг кратера Термального разлома (метка ДС). Глубина ~270 м. Спуститься туда позволит «Нереида» с модулем MK2 или запас воздуха. Заберите Ионное ядро.' },
  { id: 'rocket', title: 'Построить ракету «Нептун»', desc: 'Установите Стартовую платформу ракеты на воде у капсулы через Строитель среды (вкладка Ракета в [B], либо клавиша [G] рядом с платформой) и завершите 3 этапа сборки с Ионным ядром.' },
  { id: 'launch', title: 'Запустить ракету «Нептун»', desc: 'Подойдите к готовой ракете и нажмите [E] — покиньте планету 4547-B.' },
];

export const COMPASS_POINTS = [
  { id: 'lifepod', label: 'К7', color: '#ff9b3d', x: 0, z: 0, always: true },
  { id: 'odyssey', label: 'ОД', color: '#ff5d6c', x: -310, z: -370, always: true },
  { id: 'island', label: 'ОС', color: '#8be67c', x: 270, z: -260, always: false },
  { id: 'alien', label: 'ДС', color: '#59ffe6', x: 40, z: -390, unlockFlag: 'alien_known' },
];
