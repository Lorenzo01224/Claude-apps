-- Migrazione 002: categorie iniziali.
-- Viene eseguita una sola volta: le categorie modificate o eliminate non ricompaiono.

INSERT INTO categories (name, kind) VALUES
    ('Casa', 'expense'),
    ('Utenze', 'expense'),
    ('Spesa alimentare', 'expense'),
    ('Ristoranti e bar', 'expense'),
    ('Trasporti', 'expense'),
    ('Salute', 'expense'),
    ('Acquisti', 'expense'),
    ('Svago e viaggi', 'expense'),
    ('Abbonamenti', 'expense'),
    ('Imposte e commissioni', 'expense'),
    ('Altro', 'expense'),
    ('Stipendio', 'income'),
    ('Rimborsi e bonus', 'income'),
    ('Vendite', 'income'),
    ('Altre entrate', 'income'),
    ('Dividendi', 'investment_income'),
    ('Cedole', 'investment_income'),
    ('Interessi', 'investment_income');
