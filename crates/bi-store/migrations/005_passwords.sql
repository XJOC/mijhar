-- صيغة PHC من argon2id (الخوارزمية والمعاملات والملح في النص نفسه). NULL: لا دخول بكلمة مرور.
ALTER TABLE users ADD COLUMN password_hash TEXT;
