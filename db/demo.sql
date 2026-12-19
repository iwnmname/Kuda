-- Only make demo loads these fixtures. Use a single transaction.
-- Serialize concurrent runs with signups before checking for login collisions.
LOCK TABLE accounts IN SHARE ROW EXCLUSIVE MODE;

-- Public demo credentials from README, hashed with auth.HashPassword.
CREATE TEMP TABLE friends (login text PRIMARY KEY, name text, hash text) ON COMMIT DROP;
INSERT INTO friends VALUES
    ('ilya', 'Илья', '$argon2id$v=19$m=19456,t=2,p=1$IFd8e5Z+anF3Vvh2/2eiqQ$/qKBA/DZB3Nyalq39jNMDbfahS7uIb6WRHZHu3avEqg'),
    ('anya_demo', 'Аня', '$argon2id$v=19$m=19456,t=2,p=1$+ToBED2oWzouYXnBfMS4SQ$HEmUA8F+A3j8FMoXLqW5NT73wWM+/LXIGh4SWzIIKpU'),
    ('nikita_demo', 'Никита', '$argon2id$v=19$m=19456,t=2,p=1$TnJXKd2EnsNzPxMiG+9Xyw$5CfROHyj01KN5YC5H+YEsFx+gobu/F7FWaMzCRrAO4U'),
    ('dima_demo', 'Дима', '$argon2id$v=19$m=19456,t=2,p=1$JaV78Rv2EPS1Wy0eNjpOhw$TPieEgCIDp1JT2bpUWJ3htstKiFvbdiTTVlqzVOazMg'),
    ('katya_demo', 'Катя', '$argon2id$v=19$m=19456,t=2,p=1$MMTCLFYAEAAPn22Hmzh8GA$JYLYwFxEpk0aZU+3cMSetvIexRYLYCs6nGgWd8Sq4OA');

DO $$
DECLARE
    taken text;
BEGIN
    SELECT f.login INTO taken FROM friends f JOIN accounts a USING (login)
    WHERE a.password_hash <> f.hash LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'Логин % уже занят. Демо не изменило базу.', taken;
    END IF;
END $$;

INSERT INTO accounts (login, display_name, password_hash, avatar)
SELECT login, name, hash, CASE login WHEN 'ilya' THEN '🌿' WHEN 'anya_demo' THEN '🍒'
    WHEN 'katya_demo' THEN '🌻' WHEN 'nikita_demo' THEN '☕' ELSE '⛵' END FROM friends
ON CONFLICT (login) DO NOTHING;

-- Keep local fixture identities separate from personal circles with the same name.
CREATE SCHEMA IF NOT EXISTS demo;
CREATE TABLE IF NOT EXISTS demo.circles (
    slug text PRIMARY KEY,
    circle_id bigint UNIQUE NOT NULL REFERENCES public.circles(id) ON DELETE CASCADE
);

DO $$
DECLARE
    fixture record;
    created_id bigint;
BEGIN
    FOR fixture IN SELECT * FROM (VALUES
        ('coffee', 'Кофейни Питера'),
        ('weekend', 'Куда сходить в Питере')
    ) AS desired(slug, name)
    WHERE NOT EXISTS (SELECT FROM demo.circles c WHERE c.slug = desired.slug)
    LOOP
        INSERT INTO circles (name) VALUES (fixture.name) RETURNING id INTO created_id;
        INSERT INTO demo.circles (slug, circle_id) VALUES (fixture.slug, created_id);
        INSERT INTO circle_members (account_id, circle_id)
        SELECT a.id, created_id FROM friends f JOIN accounts a USING (login);
    END LOOP;
END $$;

UPDATE circles SET owner_id = (SELECT id FROM accounts WHERE login = 'ilya')
WHERE id IN (SELECT circle_id FROM demo.circles WHERE slug IN ('coffee','weekend')) AND owner_id IS NULL;

DO $$
DECLARE
    author bigint := (SELECT id FROM accounts WHERE login = 'katya_demo');
    collection bigint;
BEGIN
    IF NOT EXISTS (SELECT FROM demo.circles WHERE slug = 'guide') THEN
        INSERT INTO circles (name, kind, owner_id, published_at)
        VALUES ('Кофе и прогулка по центру', 'public', author, now()) RETURNING id INTO collection;
        INSERT INTO demo.circles VALUES ('guide', collection);
        INSERT INTO circle_members (account_id, circle_id) VALUES (author, collection);
    END IF;
END $$;

-- Only the demo circles receive these recommendations.
INSERT INTO recommendations
    (circle_id, seed_key, name, category, address, latitude, longitude, author_name, author_id, comment)
SELECT c.circle_id, p.key, p.name, p.category, p.address, p.lat, p.lon, a.display_name, a.id, p.comment
FROM (VALUES
    ('guide', 'start', 'Yagoda', 'Кофейня', 'Невский проспект, 15', 59.935949, 30.318890,
        'katya_demo', 'Беру кофе у Зелёного моста. Дальше иду вдоль Мойки до Дворцовой.'),
    ('guide', 'books', 'Подписные издания', 'Книжный магазин', 'Литейный проспект, 57', 59.934368, 30.347731,
        'katya_demo', 'Завершаю прогулку на втором этаже у окна с книгой и чаем.'),
    ('coffee', 'yagoda', 'Yagoda', 'Кофейня', 'Невский проспект, 15', 59.935949, 30.318890,
        'katya_demo', 'Беру капучино с собой и иду вдоль Мойки до Дворцовой.'),
    ('coffee', 'bushe', 'Буше', 'Пекарня', 'Улица Льва Толстого, 1/3', 59.965416, 30.312694,
        'nikita_demo', 'За миндальным круассаном лучше зайти с утра. В выходные мы тут завтракаем.'),
    ('coffee', 'subscriptions', 'Подписные издания', 'Книжный магазин', 'Литейный проспект, 57', 59.934368, 30.347731,
        'dima_demo', 'Поднимитесь на второй этаж. Я обычно зависаю с кофе у полки с альбомами.'),
    ('coffee', 'bolshecoffee', 'Большекофе!', 'Кофейня', 'Александровский парк, 3г', 59.954552, 30.320638,
        'anya_demo', 'Люблю брать фильтр в гроте и гулять по парку. Удобно встретиться у Горьковской.'),
    ('weekend', 'holland', 'Новая Голландия', 'Парк', 'Набережная Адмиралтейского канала, 2', 59.929587, 30.287076,
        'ilya', 'Собираемся во дворе Бутылки, берём кофе и идём гулять вдоль канала.'),
    ('weekend', 'planetarium', 'Планетарий № 1', 'Планетарий', 'Набережная Обводного канала, 74 лит. Ц', 59.911685, 30.331078,
        'nikita_demo', 'Если весь день дождь, идём сюда. С середины зала видно весь купол.'),
    ('weekend', 'erarta', 'Эрарта', 'Музей', '29-я линия В.О., 2', 59.932026, 30.251225,
        'anya_demo', 'Оставьте хотя бы пару часов на выставки. Потом можно пешком дойти до Севкабеля.'),
    ('weekend', 'harvest', 'Harvest', 'Ресторан', 'Проспект Добролюбова, 11', 59.949502, 30.301427,
        'katya_demo', 'На день рождения брали несколько блюд на всех. Особенно понравилась цветная капуста.'),
    ('weekend', 'sevcable', 'Севкабель Порт', 'Набережная', 'Кожевенная линия, 40', 59.924234, 30.242532,
        'dima_demo', 'Приезжайте за полчаса до заката. У воды ветрено, захватите толстовку.')
) AS p(slug, key, name, category, address, lat, lon, login, comment)
JOIN demo.circles c ON c.slug = p.slug
JOIN accounts a ON a.login = p.login
ON CONFLICT (circle_id, seed_key) DO UPDATE SET author_id = EXCLUDED.author_id
WHERE recommendations.author_id IS NULL;
