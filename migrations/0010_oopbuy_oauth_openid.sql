-- 0010：Oopbuy OAuth 2.0 标准字段扩展（openId 存入 oopbuy_uid，主站内部 userId 存入 oopbuy_internal_uid，以及头像）

ALTER TABLE users ADD COLUMN oopbuy_internal_uid TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN oopbuy_avatar TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_users_oopbuy_internal_uid ON users(oopbuy_internal_uid);
